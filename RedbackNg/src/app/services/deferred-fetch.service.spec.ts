import { fakeAsync, tick } from '@angular/core/testing';
import { Observable, Subject } from 'rxjs';
import { DataService } from './data.service';
import { DeferredFetchService } from './deferred-fetch.service';
import { FilterService } from './filter.service';
import { CONNECTION_LOST } from './clientws.service';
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

describe('DeferredFetchService', () => {
  let api: FakeApiService;
  let ws: FakeClientWSService;
  let log: any;
  let dataService: DataService;
  let service: DeferredFetchService;

  beforeEach(() => {
    api = new FakeApiService();
    ws = new FakeClientWSService();
    log = {debug: () => {}, info: () => {}, error: () => {}};
    let filter = new FilterService({} as any, log);
    service = new DeferredFetchService(api as any, ws as any, filter, log);
    dataService = new DataService(api as any, ws as any, {receiveHttpError: () => {}} as any, filter, log, service);
    service.finalizeRetryDelay = 0;
    setAppInjector({get: (token: any) => token === DataService ? dataService : (token === DeferredFetchService ? service : log)} as any);
  });

  it('resolves a deferred uid link when the object arrives in the stream', fakeAsync(() => {
    api.behaviors = [{chunks: [{result: [childJson('c1')]}], outcome: 'complete'}];
    let resolved: any = 'unsettled';
    service.enqueue('child', 'c1', (obj, missing) => { resolved = {obj: obj, missing: missing}; return true; });
    service.runDeferred();
    tick(5);
    expect(api.calls.length).toBe(1);
    expect(api.calls[0].filter).toEqual({uid: {$in: ['c1']}});
    expect(resolved.missing).toBeFalse();
    expect(resolved.obj).toBe(dataService.get('child', 'c1'));
    expect(service.queue.objects['child'].items.length).toBe(0);
  }));

  it('settles a missing uid to confirmed-missing after max attempts', fakeAsync(() => {
    let resolved: any = 'unsettled';
    service.enqueue('child', 'c1', (obj, missing) => { resolved = {obj: obj, missing: missing}; return true; });
    service.runDeferred();
    tick(10);
    expect(api.calls.length).toBe(3);
    expect(resolved.obj).toBeNull();
    expect(resolved.missing).toBeTrue();
    let item = service.queue.objects['child'].items[0];
    expect(item.settled).toBeTrue();
  }));

  it('resolves a settled uid item when the object is created later', fakeAsync(() => {
    let resolved: any = 'unsettled';
    service.enqueue('child', 'c1', (obj, missing) => { resolved = obj; return true; });
    service.runDeferred();
    tick(10);
    expect(resolved).toBeNull();
    dataService.receive(childJson('c1'));
    expect(resolved).toBe(dataService.get('child', 'c1'));
    expect(service.queue.objects['child'].items.length).toBe(0);
  }));

  it('resolves a deleted object as confirmed missing', fakeAsync(() => {
    api.behaviors = [{chunks: [{result: [{objectname: 'child', uid: 'c1', domain: 'root', ts: 2, deleted: true}]}], outcome: 'complete'}];
    let resolved: any = 'unsettled';
    service.enqueue('child', 'c1', (obj, missing) => { resolved = {obj: obj, missing: missing}; return true; });
    service.runDeferred();
    tick(5);
    expect(api.calls.length).toBe(1);
    expect(resolved.obj).toBeNull();
    expect(resolved.missing).toBeTrue();
    expect(dataService.get('child', 'c1')).toBeUndefined();
    expect(service.queue.objects['child'].items.length).toBe(0);
  }));

  it('does not lose items enqueued while a round is in flight', fakeAsync(() => {
    api.behaviors = [
      {chunks: [{result: []}], outcome: 'complete'},
      {chunks: [{result: [childJson('c2')]}], outcome: 'complete'}
    ];
    let r1: any = 'unsettled', r2: any = 'unsettled';
    service.enqueue('child', 'c1', (obj, missing) => { r1 = obj; return true; });
    service.runDeferred();
    tick(1);
    service.enqueue('child', 'c2', (obj, missing) => { r2 = obj; return true; });
    tick(2);
    expect(api.calls.length).toBe(2);
    expect(api.calls[1].filter.uid.$in.indexOf('c2')).toBeGreaterThan(-1);
    expect(r2).toBe(dataService.get('child', 'c2'));
    tick(3);
    let items = service.queue.objects['child'].items;
    expect(items.length).toBe(1);
    expect(items[0].settled).toBeTrue();
    expect(r1).toBeNull();
  }));

  it('retries a stalled deferred stream', fakeAsync(() => {
    api.behaviors = [
      {chunks: [{result: []}], outcome: 'stall'},
      {chunks: [{result: [childJson('c1')]}], outcome: 'complete'}
    ];
    let resolved: any = 'unsettled';
    service.enqueue('child', 'c1', obj => { resolved = obj; return true; });
    service.runDeferred();
    tick(1);
    tick(service.finalizeIdleTimeout);
    expect(service.runningFinalizations).toBe(0);
    tick(1000);
    tick(2);
    expect(api.calls.length).toBe(2);
    expect(resolved).toBe(dataService.get('child', 'c1'));
  }));

  it('resolves a filter item from the cache when the stream completes', fakeAsync(() => {
    api.behaviors = [{chunks: [{result: [{objectname: 'child', uid: 'cb', domain: 'root', ts: 1, data: {name: 'x'}, validation: {}}]}], outcome: 'complete'}];
    let resolved: any = 'unsettled';
    service.enqueueList('child', {name: 'x'}, obj => { resolved = obj; return true; });
    service.runDeferred();
    tick(5);
    expect(resolved).toBe(dataService.get('child', 'cb'));
    expect(service.queue.objects['child'].items.length).toBe(0);
  }));

  it('dedupes enqueued items and collects callbacks', () => {
    service.enqueue('child', 'c1', () => true);
    service.enqueue('child', 'c1', () => true);
    service.enqueue('child', 'c2', () => true);
    service.enqueueList('child', {name: 'x'}, () => true);
    service.enqueueList('child', {name: 'x'}, () => true);
    let items = service.queue.objects['child'].items;
    expect(items.length).toBe(3);
    let uidItems = items.filter(i => i.type == 'uid');
    expect(uidItems[0].callbacks.length).toBe(2);
    let filterItems = items.filter(i => i.type == 'filter');
    expect(filterItems[0].callbacks.length).toBe(2);
  });

  it('waits for primary fetches to settle before running rounds', fakeAsync(() => {
    api.behaviors = [{chunks: [{result: [childJson('c1')]}], outcome: 'complete'}];
    let resolved: any = 'unsettled';
    service.enqueue('child', 'c1', obj => { resolved = obj; return true; });
    dataService.fetchCount = 1;
    service.runDeferred();
    expect(api.calls.length).toBe(0);
    dataService.fetchCount = 0;
    service.runDeferred();
    tick(5);
    expect(api.calls.length).toBe(1);
    expect(resolved).toBe(dataService.get('child', 'c1'));
  }));

  it('retries a pending item when the connection is re-established', fakeAsync(() => {
    api.behaviors = [
      {chunks: [], outcome: 'error', error: CONNECTION_LOST},
      {chunks: [{result: [childJson('c1')]}], outcome: 'complete'}
    ];
    let resolved: any = 'unsettled';
    service.enqueue('child', 'c1', obj => { resolved = obj; return true; });
    service.runDeferred();
    tick(5);
    expect(api.calls.length).toBe(1);
    expect(resolved).toBe('unsettled');
    ws.states.next({connected: true});
    tick(5);
    expect(api.calls.length).toBe(2);
    expect(resolved).toBe(dataService.get('child', 'c1'));
  }));
});
