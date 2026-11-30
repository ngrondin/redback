import { fakeAsync, tick } from '@angular/core/testing';
import { Observable, Subject } from 'rxjs';
import { DataService } from './data.service';
import { DeferredFetchService } from './deferred-fetch.service';
import { RbObject } from '../datamodel';
import { FilterService } from './filter.service';
import { setAppInjector } from '../injector';

interface StreamBehavior {
  chunks: any[];
  outcome: 'complete' | 'error' | 'stall';
  error?: any;
}

class FakeApiService {
  behaviors: StreamBehavior[] = [];
  calls: {name: string, filter: any}[] = [];

  streamObjects(name: string, filter: any, search: string, sort: any) {
    this.calls.push({name: name, filter: filter});
    let behavior: StreamBehavior = this.behaviors.length > 0 ? this.behaviors.shift() : {chunks: [{result: []}], outcome: 'complete'};
    return new Observable(observer => {
      setTimeout(() => {
        behavior.chunks.forEach(c => observer.next(c));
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

const childJson = (uid: string, ts: number = 1) => ({
  objectname: 'child',
  uid: uid,
  domain: 'root',
  ts: ts,
  data: {name: 'Child ' + uid},
  validation: {name: {editable: true}}
});

const parentJson = (uid: string, attribute: string, value: any, relatedObject: string, link: string) => ({
  objectname: 'parent',
  uid: uid,
  domain: 'root',
  ts: 1,
  data: {[attribute]: value},
  validation: {[attribute]: {related: {object: relatedObject, link: link}}}
});

describe('DataService related linking', () => {
  let api: FakeApiService;
  let ws: FakeClientWSService;
  let log: any;
  let service: DataService;
  let deferred: DeferredFetchService;

  beforeEach(() => {
    api = new FakeApiService();
    ws = new FakeClientWSService();
    log = {debug: () => {}, info: () => {}, error: () => {}};
    let filter = new FilterService({} as any, log);
    deferred = new DeferredFetchService(api as any, ws as any, filter, log);
    service = new DataService(api as any, ws as any, {receiveHttpError: () => {}} as any, filter, log, deferred);
    deferred.finalizeRetryDelay = 0;
    setAppInjector({get: (token: any) => token === DataService ? service : (token === DeferredFetchService ? deferred : log)} as any);
  });

  it('picks the related object with domain priority when cached', () => {
    service.receive({objectname: 'child', uid: 'ca', domain: 'root', ts: 1, data: {name: 'x'}, validation: {}});
    service.receive({objectname: 'child', uid: 'cb', domain: 'd1', ts: 1, data: {name: 'x'}, validation: {}});
    let parent = new RbObject({objectname: 'parent', uid: 'p1', domain: 'd1', ts: 1, data: {owner: 'x'}, validation: {owner: {related: {object: 'child', link: 'name'}}}});
    expect(parent.getRelated('owner').uid).toBe('cb');
    expect(deferred.queue.objects['child'] == null || deferred.queue.objects['child'].items.length == 0).toBeTrue();
  });

  it('discards a stale callback when the attribute value changed', fakeAsync(() => {
    api.behaviors = [
      {chunks: [{result: [childJson('c1')]}], outcome: 'complete'},
      {chunks: [{result: [childJson('c2')]}], outcome: 'complete'}
    ];
    let parent = new RbObject(parentJson('p1', 'owner', 'c1', 'child', 'uid'));
    parent.data['owner'] = 'c2';
    parent.related['owner'] = null;
    parent._linkMissingRelated();
    deferred.runDeferred();
    tick(5);
    expect(parent.getRelated('owner')).toBe(service.get('child', 'c2'));
    expect(service.get('child', 'c1')).not.toBe(parent.getRelated('owner'));
    expect(parent.loadingRelated).not.toContain('owner');
  }));

  it('dedupes deferred fetches for repeated array values', () => {
    let parent = new RbObject({objectname: 'parent', uid: 'p1', domain: 'root', ts: 1, data: {members: ['c1', 'c1']}, validation: {members: {related: {object: 'child', link: 'uid'}}}});
    let items = deferred.queue.objects['child'].items;
    expect(items.length).toBe(1);
    expect(items[0].callbacks.length).toBe(1);
    expect(parent.loadingRelated).toContain('members');
  });
});
