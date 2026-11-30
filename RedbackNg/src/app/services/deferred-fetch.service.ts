import { Injectable } from '@angular/core';
import { ApiService } from './api.service';
import { Subscription } from 'rxjs';
import { RbObject } from '../datamodel';
import { ClientWSService, CONNECTION_LOST } from './clientws.service';
import { FilterService } from './filter.service';
import { Hasher } from '../helpers';
import { LogService } from './log.service';

const FINALIZE_IDLE_TIMEOUT = 30000;
const FINALIZE_RETRY_DELAY = 10000;
const FINALIZE_MAX_ATTEMPTS = 3;
const FINALIZE_MAX_CONCURRENT = 3;

//Returns true when the callback is done waiting for the object (linked, or confirmed missing)
export type DeferredCallback = (object: RbObject | null, confirmedMissing: boolean) => boolean;

//The object store that feeds the deferred fetch service: it must accept raw JSON,
//answer cache queries, and report when no primary fetch is in flight.
export interface DeferredFetchSource {
  receive(json: any): RbObject | null;
  list(name: string, filter: any): RbObject[];
  isIdle(): boolean;
}

export class DeferredItem {
  type: 'uid' | 'filter';
  uid: string;
  filter: any;
  filterHash: number;
  callbacks: DeferredCallback[] = [];
  attempts: number = 0;
  lastAttempt: number = 0;
  inFlight: boolean = false;
  settled: boolean = false;

  constructor(type: 'uid' | 'filter', uid?: string, filter?: any, filterHash?: number) {
    this.type = type;
    this.uid = uid;
    this.filter = filter;
    this.filterHash = filterHash;
  }

  toString() : string {
    return this.type + " " + (this.type == 'uid' ? this.uid : JSON.stringify(this.filter)) + " [" + this.callbacks.length + " callbacks]";
  }
}

export class DeferredObject {
  id: number = objId++;
  objectname: string;
  items: DeferredItem[] = [];

  constructor(on: string) {
    this.objectname = on;
  }
  
  addUid(uid: string, callback: DeferredCallback) {
    let item = this.items.find(i => i.type == 'uid' && i.uid == uid);
    if(item == null) {
      item = new DeferredItem('uid', uid);
      this.items.push(item);
    }
    item.callbacks.push(callback);
  }

  addFilter(filter: any, callback: DeferredCallback) {
    let filterHash = Hasher.hash(filter);
    let item = this.items.find(i => i.type == 'filter' && i.filterHash == filterHash);
    if(item == null) {
      item = new DeferredItem('filter', null, filter, filterHash);
      this.items.push(item);
    }
    item.callbacks.push(callback);
  }

  toString() : string {
    return this.objectname + " [id:" + this.id + ", " + this.items.length + " items]";
  }
}

export class DeferredFetchQueue {
  objects: {[key: string]: DeferredObject} = {};

  get(name: string): DeferredObject {
    if(this.objects[name] == null) this.objects[name] = new DeferredObject(name);
    return this.objects[name];
  }

  clear(name: string) {
    if(this.objects[name] != null) {
      delete this.objects[name];
    }
  }

  clearAll() {
    this.objects = {};
  }
}

let objId = 0;

@Injectable({
  providedIn: 'root'
})
export class DeferredFetchService {
  queue: DeferredFetchQueue = new DeferredFetchQueue();
  runningFinalizations: number = 0;
  finalizeIdleTimeout: number = FINALIZE_IDLE_TIMEOUT;
  finalizeRetryDelay: number = FINALIZE_RETRY_DELAY;
  finalizeMaxAttempts: number = FINALIZE_MAX_ATTEMPTS;
  private finalizeTimer: any = null;
  private source: DeferredFetchSource = null;

  constructor(
    private apiService: ApiService,
    private clientWSService: ClientWSService,
    private filterService: FilterService,
    private logService: LogService
  ) {
    this.clientWSService.getStateObservable().subscribe(state => {
      if(state.connected) this.runDeferred();
    });
  }

  attach(source: DeferredFetchSource) {
    this.source = source;
  }

  enqueue(name: string, uid: string, callback: DeferredCallback) {
    this.queue.get(name).addUid(uid, callback);
  }

  enqueueList(name: string, filter: any, callback: DeferredCallback) {
    this.queue.get(name).addFilter(filter, callback);
  }

  clearAll() {
    this.queue.clearAll();
    this.runningFinalizations = 0;
    if(this.finalizeTimer != null) {
      clearTimeout(this.finalizeTimer);
      this.finalizeTimer = null;
    }
  }

  objectReceived(obj: RbObject) {
    this.resolveWatched(obj);
  }

  runDeferred() {
    if(this.source == null || !this.source.isIdle()) return;
    let started = 0;
    let now = (new Date()).getTime();
    for(const objectname of Object.keys(this.queue.objects)) {
      if(started >= FINALIZE_MAX_CONCURRENT) break;
      let deferredObject = this.queue.objects[objectname];
      let due = deferredObject.items.filter(i => !i.inFlight && !i.settled && (i.attempts == 0 || now >= i.lastAttempt + i.attempts * this.finalizeRetryDelay));
      if(due.length == 0) continue;
      this.runDeferredRound(objectname, deferredObject, due);
      started++;
    }
    this.scheduleNextRun();
    this.clientWSService.sendUnsentSubscriptionRequests();
  }

  private runDeferredRound(objectname: string, deferredObject: DeferredObject, items: DeferredItem[]) {
    this.runningFinalizations++;
    items.forEach(i => i.inFlight = true);
    let uids: string[] = [];
    let filters: any[] = [];
    items.forEach(i => { if(i.type == 'uid') uids.push(i.uid); else filters.push(i.filter); });
    let filter: any = null;
    if(uids.length > 0) filter = {uid: {$in: uids}};
    if(filters.length > 0) {
      let or: any[] = filters.slice();
      if(filter != null) or.push(filter);
      filter = {$or: or};
    }
    //this.logService.info("Executing deferred request " + objectname + ":" + deferredObject.id + " (" + uids.length + " uids, " + filters.length + " filters)");
    let sub: Subscription | null = null;
    let stallTimer: any = null;
    const clearStall = () => {
      if(stallTimer != null) {
        clearTimeout(stallTimer);
        stallTimer = null;
      }
    };
    const fail = (error: any) => {
      clearStall();
      this.runningFinalizations--;
      items.forEach(i => { if(deferredObject.items.indexOf(i) > -1) i.inFlight = false; });
      if(error != null) this.logService.error("Error finalizing deferred fetch for " + objectname + ": " + error);
      if(error != CONNECTION_LOST) setTimeout(() => this.runDeferred(), 1000);
    };
    const startStall = () => {
      stallTimer = setTimeout(() => {
        stallTimer = null;
        this.logService.error("Deferred stream for " + objectname + " stalled, retrying");
        let s = sub;
        sub = null;
        if(s != null) s.unsubscribe();
        fail(null);
      }, this.finalizeIdleTimeout);
    };
    sub = this.apiService.streamObjects(objectname, filter, null, null).subscribe({
      next: resp => {
        clearStall();
        startStall();
        resp.result.forEach(json => {
          try {
            let obj = this.source.receive(json);
            let uidItem = items.find(i => i.type == 'uid' && i.uid == json.uid);
            if(uidItem != null) this.resolveItem(deferredObject, uidItem, obj, obj == null);
          } catch(error) {
            this.logService.error("Error finalizing deferred fetch for " + objectname + ": " + error);
          }
        });
      },
      complete: () => {
        clearStall();
        this.runningFinalizations--;
        let now = (new Date()).getTime();
        items.forEach(i => {
          if(deferredObject.items.indexOf(i) == -1) return;
          i.inFlight = false;
          if(i.type == 'filter') {
            let cached = this.source.list(objectname, i.filter);
            if(cached.length > 0) this.resolveItem(deferredObject, i, cached[0], false);
          }
          if(deferredObject.items.indexOf(i) == -1) return;
          i.attempts++;
          i.lastAttempt = now;
          if(i.attempts >= this.finalizeMaxAttempts) {
            i.settled = true;
            i.callbacks.forEach(cb => this.fireCallback(cb, null, true));
          }
        });
        this.runDeferred();
      },
      error: error => {
        fail(error);
      }
    });
    startStall();
  }

  private resolveItem(deferredObject: DeferredObject, item: DeferredItem, obj: RbObject | null, confirmedMissing: boolean) {
    if(deferredObject.items.indexOf(item) == -1) return;
    let consumed = false;
    //this.logService.info("Resolving item " + item + " on object " + deferredObject);
    item.callbacks.forEach(cb => {
      if(this.fireCallback(cb, obj, confirmedMissing)) consumed = true;
    });
    if(consumed) {
      let index = deferredObject.items.indexOf(item);
      if(index > -1) deferredObject.items.splice(index, 1);
      item.inFlight = false;
    }
  }

  private fireCallback(cb: DeferredCallback, obj: RbObject | null, confirmedMissing: boolean) : boolean {
    let consumed = false;
    try {
      //this.logService.info("Launching callback with object " + (obj != null ? obj.objectname + "." + obj.uid : "null"));
      consumed = cb(obj, confirmedMissing) == true;
    } catch(error) {
      this.logService.error("Error in deferred related callback: " + error);
    }
    return consumed;
  }

  private resolveWatched(obj: RbObject) {
    let deferredObject = this.queue.objects[obj.objectname];
    if(deferredObject == null) return;
    for(let i = deferredObject.items.length - 1; i >= 0; i--) {
      let item = deferredObject.items[i];
      if(!item.settled) continue;
      let matches = item.type == 'uid' ? item.uid == obj.uid : this.filterService.applies(item.filter, obj);
      if(matches) {
        deferredObject.items.splice(i, 1);
        item.callbacks.forEach(cb => this.fireCallback(cb, obj, false));
      }
    }
  }

  private scheduleNextRun() {
    let now = (new Date()).getTime();
    let earliest = -1;
    for(const objectname of Object.keys(this.queue.objects)) {
      for(const item of this.queue.objects[objectname].items) {
        if(item.inFlight || item.settled || item.attempts == 0) continue;
        let due = item.lastAttempt + item.attempts * this.finalizeRetryDelay;
        if(due > now && (earliest == -1 || due < earliest)) earliest = due;
      }
    }
    if(this.finalizeTimer != null) {
      clearTimeout(this.finalizeTimer);
      this.finalizeTimer = null;
    }
    if(earliest > -1) {
      this.finalizeTimer = setTimeout(() => {
        this.finalizeTimer = null;
        this.runDeferred();
      }, earliest - now + 50);
    }
  }
}
