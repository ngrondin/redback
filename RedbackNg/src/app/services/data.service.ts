import { Injectable } from '@angular/core';
import { ApiService } from './api.service';
import { Observable, of, Observer, Subject, timeout } from 'rxjs';
import { RbObject, RbFile, RbAggregate, RbObjectTransaction } from '../datamodel';
import { ErrorService } from './error.service';
import { ClientWSService, CONNECTION_LOST } from './clientws.service';
import { FilterService } from './filter.service';
import { LogService } from './log.service';
import { DeferredFetchService, DeferredFetchSource } from './deferred-fetch.service';

const FETCH_IDLE_TIMEOUT = 120000;


@Injectable({
  providedIn: 'root'
})
export class DataService implements DeferredFetchSource {
  allObjects: { [objectname: string]: { [uid: string]: RbObject } };
  fetchCount: number = 0;
  objectUpdateObservers: Observer<RbObject>[] = [];
  connected: Subject<void> = new Subject<void>();

  constructor(
    private apiService: ApiService,
    private clientWSService: ClientWSService,
    private errorService: ErrorService,
    private filterService: FilterService,
    private logService: LogService,
    private deferredFetch: DeferredFetchService
  ) {
    this.allObjects = {};
    this.deferredFetch.attach(this);
    this.clientWSService.getObjectUpdateObservable().subscribe({
      next: (json) => {
        let list = Array.isArray(json) ? json : [json];
        list.forEach(json => this.receive(json));
        this.deferredFetch.runDeferred();            
      }
    });
    this.clientWSService.getStateObservable().subscribe(state => {
      if(state.connected) this.connected.next();
    });
  }

  clear() {
    this.allObjects = {};
    this.deferredFetch.clearAll();
    this.clientWSService.clearSubscriptions();
    this.objectUpdateObservers = []; 
  }

  isIdle() : boolean {
    return this.fetchCount == 0;
  }

  get(objectname: string, uid: string) : RbObject {
    if(this.allObjects[objectname] != null) {
      return this.allObjects[objectname][uid];
    }
    return null;
  }

  put(rbObject: RbObject) {
    if(this.allObjects[rbObject.objectname] == null) this.allObjects[rbObject.objectname] = {};
    this.allObjects[rbObject.objectname][rbObject.uid] = rbObject;
  }

  remove(rbObject: RbObject) {
    var objMap = this.allObjects[rbObject.objectname];
    if(objMap != null) delete objMap[rbObject.uid];
  }

  list(objectname: string, filter: any) : RbObject[] {
    var ret = [];
    if(this.allObjects[objectname] != null) {  
      let objects = Object.values(this.allObjects[objectname]);
      for(const o of objects) {
        if(this.filterService.applies(filter, o)) {
          ret.push(o);
        }
      }
    }
    return ret;
  }

  findFirst(objectname: string, filter: any) : RbObject {
    if(this.allObjects[objectname] != null) {  
      let objects = Object.values(this.allObjects[objectname]);
      for(const o of objects) {
        if(this.filterService.applies(filter, o)) {
          return o;
        }
      }
    }
    return null;
  }

  fetch(objectname: string, uid: string) : Observable<RbObject> {
    return new Observable<RbObject>((observer) => {
      this.fetchCount++;
      this.apiService.getObject(objectname, uid).pipe(timeout(FETCH_IDLE_TIMEOUT)).subscribe({
        next: resp => {
          const rbObject = this.receive(resp);
          observer.next(rbObject);
        },
        complete: () => {
          observer.complete();
          this.fetchCount--;
          this.deferredFetch.runDeferred();
        },
        error: error => {
          this.fetchFailed(observer, error);
        }
      });
    });
  }

  fetchFirst(name: string, filter: any, search: string, sort: any) : Observable<RbObject> {
    return new Observable((observer) => {
      this.fetchCount++;
      this.apiService.listObjects(name, filter, search, sort, 0, 1, false).pipe(timeout(FETCH_IDLE_TIMEOUT)).subscribe({
        next: resp => {
          const rbObjectArray = Object.values(resp.list).map(json => this.receive(json));
          observer.next(rbObjectArray.length == 1 ? rbObjectArray[0] : null);
        }, 
        complete: () => {
          observer.complete();      
          this.fetchCount--;      
          this.deferredFetch.runDeferred();
        },
        error: error => {
          this.fetchFailed(observer, error);
        }
      })
    });
  }

  fetchList(name: string, filter: any, search: string, sort: any, page: number, pageSize: number, addRelated: boolean) : Observable<any> {
    return new Observable((observer) => {
      this.fetchCount++;
      this.apiService.listObjects(name, filter, search, sort, page, pageSize, false).pipe(timeout(FETCH_IDLE_TIMEOUT)).subscribe({
        next: resp => {
          const rbObjectArray = Object.values(resp.list).map(json => this.receive(json));
          observer.next(rbObjectArray);
        }, 
        complete: () => {
          observer.complete();
          this.fetchCount--;
          this.deferredFetch.runDeferred();
        },
        error: error => {
          this.fetchFailed(observer, error);
        }
      })
    });
  }

  fetchEntireList(name: string, filter: any, search: string|null, sort: any) : Observable<any> {
    return new Observable((observer) => {
      this.fetchCount++;
      if(this.apiService.canStream()) {
        this.apiService.streamObjects(name, filter, search, sort).pipe(timeout(FETCH_IDLE_TIMEOUT)).subscribe({
          next: resp => {
            const rbObjectArray = Object.values(resp.result).map(json => this.receive(json));
            observer.next(rbObjectArray);
          },
          complete: () => {
            observer.complete();
            this.fetchCount--;
            this.deferredFetch.runDeferred();
          },
          error: error => {
            this.fetchFailed(observer, error);
          }
        });
      } else {
        this._fetchEntireList(observer, name, filter, search, sort, 0, 500);
      }
    });
  }

  _fetchEntireList(observer: any, name: string, filter: any, search: string, sort: any, page: number, pageSize: number)  {
    this.apiService.listObjects(name, filter, search, sort, page, pageSize, false).pipe(timeout(FETCH_IDLE_TIMEOUT)).subscribe({
      next: resp => {
        const rbObjectArray = Object.values(resp.list).map(json => this.receive(json));
        observer.next(rbObjectArray);
        if(resp.list.length == pageSize) {
          this._fetchEntireList(observer, name, filter, search, sort, page + 1, pageSize);
        } else {
          observer.complete();
          this.fetchCount--;
          this.deferredFetch.runDeferred();
        }
      }, 
      error: error => {
        this.fetchFailed(observer, error);
      }
    })
  } 

  fetchRelatedList(name: string, uid: string, attribute: string, filter: any, search: string, sort: any, addRelated: boolean) : Observable<any> {
    return new Observable((observer) => {
      this.fetchCount++;
      this.apiService.listRelatedObjects(name, uid, attribute, filter, search, sort, false).pipe(timeout(FETCH_IDLE_TIMEOUT)).subscribe({
        next: resp => {
          const rbObjectArray = Object.values(resp.list).map(json => this.receive(json));
          observer.next(rbObjectArray);
        },
        complete: () => {
          observer.complete();
          this.fetchCount--;
          this.deferredFetch.runDeferred();
        },
        error: error => {
          this.fetchFailed(observer, error);
        }
      });
    });
  }

  //A lost connection is not shown, the datasets fetch again once it is back
  private fetchFailed(observer: any, error: any) {
    if(error != CONNECTION_LOST) this.errorService.receiveHttpError(error);
    observer.error(error);
    this.fetchCount--;
    this.deferredFetch.runDeferred();
  }

  receive(json: any) : RbObject {
    //this.logService.debug("Data Service : receive (object: " + json.objectname + ", uid: " + json.uid + ")");
    let rbObject : RbObject = this.get(json.objectname, json.uid);
    if(rbObject != null) {
      rbObject.updateFromJSON(json);
    } else {
      rbObject = new RbObject(json);
      this.put(rbObject);
      this.clientWSService.subscribeToUniqueObjectUpdate(rbObject.objectname, rbObject.uid);
    }
    if(rbObject.deleted) {
      this.remove(rbObject);
      return null;
    } else {
      this.deferredFetch.objectReceived(rbObject);
      this.objectUpdateObservers.forEach((observer) => observer.next(rbObject));
      return rbObject;
    }
  }

  pushToServer(rbObject: RbObject) {
    let upd: any = {};
    for(const attribute of rbObject.updatedAttributes) {
        upd[attribute] = rbObject.data[attribute];
    }
    this.apiService.updateObject(rbObject.objectname, rbObject.uid, upd).subscribe(
      resp => {
        this.receive(resp)
      },
      error => {
        this.errorService.receiveHttpError(error);
        rbObject.refresh();
      }
    );
  }

  pushTransactionToServer(tx: RbObjectTransaction) {
    if(tx.objects.length == 1) {
      this.pushToServer(tx.objects[0]);
    } else if(tx.objects.length > 1) {
      let multi = [];
      for(let object of tx.objects) {
        let upd: any = {};
        for(const attribute of object.updatedAttributes) {
            upd[attribute] = object.data[attribute];
        }
        multi.push({key: object.uid, action:"update", object: object.objectname, uid: object.uid, data: upd});
      }
      this.apiService.objectMulti(multi).subscribe({
        next: (resp) => {
          var objects = Object.keys(resp).map(key => this.receive(resp[key]))
        },
        error: (error) => {
          this.errorService.receiveHttpError(error);
        }
      })
    }
  }

  create(name: string, uid: string, data: any) : Observable<RbObject> {
    const apiObservable = this.apiService.createObject(name, uid, data);
    const dataObservable = new Observable<RbObject>((observer) => {
      apiObservable.subscribe(
        resp => {
          const newObj: RbObject = this.receive(resp);
          observer.next(newObj);
          observer.complete();
        },
        error => {
          this.errorService.receiveHttpError(error);
          observer.error(error);
        }
      );
    })
    return dataObservable;     
  }

  delete(rbObject: RbObject) : Observable<any> {
    const apiObservable = this.apiService.deleteObject(rbObject.objectname, rbObject.uid);
    const dataObservable = new Observable<RbObject>((observer) => {
      apiObservable.subscribe(
        resp => {
          observer.next(resp);
          observer.complete();
        },
        error => {
          this.errorService.receiveHttpError(error);
          observer.error(error);
        }
      );
    })
    return dataObservable;     
  }

  createInMemory(name: string, uid: string, data: any) : Observable<RbObject> {
    return new Observable<RbObject>((observer) => {
      let newObj: RbObject = new RbObject({objectname: name, uid: uid, data: data});
      this.put(newObj);
      observer.next(newObj);
      observer.complete();
    });
  }

  executeObjectFunction(rbObject: RbObject, func: string, param: string, timeout: number) : Observable<null> {
    return new Observable<null>((observer) => {
      this.apiService.executeObject(rbObject.objectname, rbObject.uid, func, param, timeout).subscribe({
        next: (resp) => {
          if(!this.clientWSService.isConnected()) this.receive(resp);
          observer.next(null);
          observer.complete();
        },
        error: (error) => {
          this.errorService.receiveHttpError(error);
          observer.error(error);
        },
        complete: () => {}
      });
    });
  }
  
  executeGlobalFunction(func: string, param: any, timeout: number) : Observable<null> {
    return new Observable<null>((observer) => {
      this.apiService.executeGlobal(func, param, timeout).subscribe({
        next: (resp) => {
          observer.next(resp);
          observer.complete();
        },
        error: (error) => {
          this.errorService.receiveHttpError(error);
          observer.error(error);
        },
        complete: () => {}
      });
    });
  }

  aggregate(name: string, filter: any, search: string, tuple: any, metrics: any, base: any, page: number = 0, pageSize: number = 50) : Observable<RbAggregate[]> {
    return new Observable<RbAggregate[]>((observer) => {
      this.fetchCount++;
      this.apiService.aggregateObjects(name, filter, search, tuple, metrics, base, page, pageSize).pipe(timeout(FETCH_IDLE_TIMEOUT)).subscribe({
        next: (resp) => {
          const rbAggregateArray = Object.values(resp.list).map(json => new RbAggregate(json, this));
          observer.next(rbAggregateArray);
        }, 
        complete: () => {
          observer.complete();
          this.fetchCount--;
          this.deferredFetch.runDeferred();
        },
        error: (error) => {
          this.fetchFailed(observer, error);
        }
      })
    })
  }



  export(name: string, filter: any, search: string) : Observable<any> {
    return new Observable<null>((observer) => {
      this.apiService.exportObjects(name, filter, search).subscribe(
        resp => {
          const url = window.URL.createObjectURL(new Blob([...resp]));
          const link = document.createElement('a');
          link.href = url;
          link.setAttribute('download', 'export.csv');
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          observer.next(null);
          observer.complete();
        },
        error => {
          this.errorService.receiveHttpError(error);
          observer.error(error);
        }
      );
    });
  }

  subscribeToCreation(id: string, object: String, filter: any) {
    this.clientWSService.subscribeToFilterObjectUpdate(object, filter, id);
  }

  getObjectUpdateObservable() : Observable<any>  {
    return new Observable<any>((observer) => {
      this.objectUpdateObservers.push(observer);
    });
  }


}
