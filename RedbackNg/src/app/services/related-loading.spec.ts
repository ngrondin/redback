import { fakeAsync, tick } from '@angular/core/testing';
import { Observable, Subject } from 'rxjs';
import { DataService } from './data.service';
import { DeferredFetchService } from './deferred-fetch.service';
import { RbObject } from '../datamodel';
import { FilterService } from './filter.service';
import { setAppInjector } from '../injector';

class FakeApiService {
  listResponses: any[] = [];
  listCalls: {name: string, filter: any, page: number}[] = [];
  streamBehaviors: any[] = [];
  streamCalls: {name: string, filter: any}[] = [];

  listObjects(name: string, filter: any, search: string, sort: any, page: number, pageSize: number, addRelated: boolean) {
    this.listCalls.push({name: name, filter: filter, page: page});
    let resp = this.listResponses.length > 0 ? this.listResponses.shift() : {list: {}};
    return new Observable(observer => {
      setTimeout(() => {
        observer.next(resp);
        observer.complete();
      }, 1);
    });
  }

  canStream() { return true; }

  streamObjects(name: string, filter: any, search: string, sort: any) {
    this.streamCalls.push({name: name, filter: filter});
    let behavior: any = this.streamBehaviors.length > 0 ? this.streamBehaviors.shift() : {chunks: [{result: []}], outcome: 'complete'};
    return new Observable(observer => {
      setTimeout(() => {
        behavior.chunks.forEach((c: any) => observer.next(c));
      }, 1);
      if(behavior.outcome == 'complete') {
        setTimeout(() => observer.complete(), 2);
      } else if(behavior.outcome == 'error') {
        setTimeout(() => observer.error(behavior.error), 2);
      }
    });
  }
}

class FakeClientWSService {
  objectUpdates = new Subject<any>();
  states = new Subject<any>();
  uniqueSubscriptions: any[] = [];

  getObjectUpdateObservable() { return this.objectUpdates.asObservable(); }
  getStateObservable() { return this.states.asObservable(); }
  subscribeToUniqueObjectUpdate(objectname: string, uid: string) { this.uniqueSubscriptions.push({objectname: objectname, uid: uid}); }
  clearSubscriptions() { this.uniqueSubscriptions = []; }
  sendUnsentSubscriptionRequests() {}
}

//Mimics the parts of RbDatasetComponent that matter for the related-loading flow:
//it keeps the fetched objects, registers itself on each of them, and records
//the objectUpdated() notifications (the source of the 'update' events views listen to).
class DatasetEmu {
  objects: RbObject[] = [];
  updates: RbObject[] = [];

  constructor(private dataService: DataService) {
    this.dataService.getObjectUpdateObservable().subscribe(o => this.receiveUpdatedObject(o));
  }

  setData(data: RbObject[]) {
    for(let o of data) {
      if(!this.objects.includes(o)) {
        this.objects.push(o);
        o.addSet(this as any);
      }
    }
  }

  receiveUpdatedObject(o: RbObject) {
    if(o.objectname == 'parent' && o.deleted == false && !this.objects.includes(o)) this.setData([o]);
  }

  objectUpdated(o: RbObject) {
    this.updates.push(o);
  }
}

const parentJson = (uid: string, attribute: string, value: any, relatedObject: string, link: string, domain: string = 'root') => ({
  objectname: 'parent',
  uid: uid,
  domain: domain,
  ts: 1,
  data: {[attribute]: value},
  validation: {[attribute]: {related: {object: relatedObject, link: link}}}
});

const childJson = (uid: string, domain: string = 'root', extra?: any) => ({
  objectname: 'child',
  uid: uid,
  domain: domain,
  ts: 1,
  data: Object.assign({name: 'Child ' + uid}, extra != null ? extra : {}),
  validation: {name: {editable: true}}
});

describe('Related loading end-to-end (dataset + deferred fetch)', () => {
  let api: FakeApiService;
  let ws: FakeClientWSService;
  let log: any;
  let service: DataService;
  let deferred: DeferredFetchService;

  beforeEach(() => {
    api = new FakeApiService();
    ws = new FakeClientWSService();
    log = {debug: () => {}, info: () => {}, error: (m: any) => { throw new Error('LOGGED ERROR: ' + m); }};
    let filter = new FilterService({} as any, log);
    deferred = new DeferredFetchService(api as any, ws as any, filter, log);
    service = new DataService(api as any, ws as any, {receiveHttpError: (e: any) => { throw new Error('HTTP ERROR: ' + e); }} as any, filter, log, deferred);
    deferred.finalizeRetryDelay = 0;
    setAppInjector({get: (token: any) => token === DataService ? service : (token === DeferredFetchService ? deferred : log)} as any);
  });

  it('links uid-related on a ~50 item list fetch and updates the dataset for every parent', fakeAsync(() => {
    let list: any = {};
    for(let i = 1; i <= 49; i++) list['p' + i] = parentJson('p' + i, 'owner', 'c' + i, 'child', 'uid');
    api.listResponses = [{list: list}];
    let children = [];
    for(let i = 1; i <= 49; i++) children.push(childJson('c' + i));
    api.streamBehaviors = [{chunks: [{result: children}], outcome: 'complete'}];

    let ds = new DatasetEmu(service);
    service.fetchList('parent', null, null, null, 0, 50, false).subscribe({next: data => ds.setData(data)});
    tick(10);

    expect(api.streamCalls.length).toBe(1);
    expect(api.streamCalls[0].filter).toEqual({uid: {$in: Array.from({length: 49}, (_, i) => 'c' + (i + 1))}});
    for(let i = 1; i <= 49; i++) {
      let p: RbObject = service.get('parent', 'p' + i);
      expect(p.related['owner']).toBe(service.get('child', 'c' + i));
      expect(p.loadingRelated).not.toContain('owner');
      expect(p.get('owner.name')).toBe('Child c' + i);
    }
    expect(ds.objects.length).toBe(49);
    let parentUpdates = ds.updates.filter(o => o.objectname == 'parent');
    expect(parentUpdates.length).toBeGreaterThanOrEqual(49);
  }));

  it('links filter-related on a ~50 item list fetch', fakeAsync(() => {
    let list: any = {};
    for(let i = 1; i <= 49; i++) list['p' + i] = parentJson('p' + i, 'owner', 'x' + (i % 7), 'child', 'name');
    api.listResponses = [{list: list}];
    let children = [];
    for(let i = 0; i < 7; i++) children.push({objectname: 'child', uid: 'cb' + i, domain: 'root', ts: 1, data: {name: 'x' + i}, validation: {}});
    api.streamBehaviors = [{chunks: [{result: children}], outcome: 'complete'}];

    let ds = new DatasetEmu(service);
    service.fetchList('parent', null, null, null, 0, 50, false).subscribe({next: data => ds.setData(data)});
    tick(10);

    for(let i = 1; i <= 49; i++) {
      let p: RbObject = service.get('parent', 'p' + i);
      let expected = service.get('child', 'cb' + (i % 7));
      expect(p.related['owner']).toBe(expected);
      expect(p.loadingRelated).not.toContain('owner');
      expect(p.get('owner.name')).toBe('x' + (i % 7));
    }
    expect(ds.updates.filter(o => o.objectname == 'parent').length).toBeGreaterThanOrEqual(49);
  }));

  it('does not leave a loading flag when a stale value is discarded and the attribute later becomes null', fakeAsync(() => {
    service.receive(childJson('c2'));
    api.streamBehaviors = [{chunks: [{result: [childJson('c1')]}], outcome: 'complete'}];
    let parent = new RbObject(parentJson('p1', 'owner', 'c1', 'child', 'uid'));
    expect(parent.loadingRelated).toContain('owner');
    parent.data['owner'] = 'c2';
    parent.related['owner'] = null;
    parent._linkMissingRelated();
    expect(parent.related['owner']).toBe(service.get('child', 'c2'));
    deferred.runDeferred();
    tick(5);
    expect(parent.loadingRelated).not.toContain('owner');
    expect(parent.related['owner']).toBe(service.get('child', 'c2'));
    parent.data['owner'] = null;
    parent.related['owner'] = null;
    parent._linkMissingRelated();
    expect(parent.loadingRelated).not.toContain('owner');
    expect(parent.get('owner.name')).toBeNull();
  }));

  it('does not mark attributes with empty array values as loading', () => {
    let parent = new RbObject({objectname: 'parent', uid: 'p1', domain: 'root', ts: 1, data: {members: []}, validation: {members: {related: {object: 'child', link: 'uid'}}}});
    expect(parent.loadingRelated).not.toContain('members');
    expect(parent.get('members.name')).toBeNull();
    let items = deferred.queue.objects['child'] == null ? [] : deferred.queue.objects['child'].items;
    expect(items.length).toBe(0);
  });

  it('returns null instead of throwing when a dotted attribute targets an array related', () => {
    let parent = new RbObject({objectname: 'parent', uid: 'p1', domain: 'root', ts: 1, data: {members: ['c1', 'c2']}, validation: {members: {related: {object: 'child', link: 'uid'}}}});
    service.receive(childJson('c1'));
    service.receive(childJson('c2'));
    parent._linkMissingRelated();
    expect(parent.get('members.name')).toBeNull();
    expect(parent.getRelated('members.name')).toBeNull();
  });

  it('links uid-related on a fetchEntireList (streaming) fetch', fakeAsync(() => {
    let parents = [];
    for(let i = 1; i <= 49; i++) parents.push(parentJson('p' + i, 'owner', 'c' + i, 'child', 'uid'));
    api.streamBehaviors = [
      {chunks: [{result: parents.slice(0, 25)}, {result: parents.slice(25)}], outcome: 'complete'},
      {chunks: [{result: Array.from({length: 49}, (_, i) => childJson('c' + (i + 1)))}], outcome: 'complete'}
    ];

    let ds = new DatasetEmu(service);
    service.fetchEntireList('parent', null, null, null).subscribe({next: data => ds.setData(data)});
    tick(20);

    for(let i = 1; i <= 49; i++) {
      let p: RbObject = service.get('parent', 'p' + i);
      expect(p.related['owner']).toBe(service.get('child', 'c' + i));
      expect(p.loadingRelated).not.toContain('owner');
    }
    expect(ds.updates.filter(o => o.objectname == 'parent').length).toBeGreaterThanOrEqual(49);
  }));
});
