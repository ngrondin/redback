import { Injectable } from '@angular/core';
import { Observable, Observer, throwError } from 'rxjs';
import { UUID } from 'angular2-uuid';
import { Platform } from '@angular/cdk/platform';
// @ts-ignore
import * as pako from 'pako';
import { SecurityService } from './security.service';
import { LogService } from './log.service';
import { ValueComparator } from '../helpers';
import packageJson from '../../../package.json';

export const CONNECTION_LOST = "Connection lost";
const SUBSCRIPTION_RETRY = 10000;

export class Upload {
  uploaduid = UUID.UUID();
  chunkSeq = 0;
  chunkSize = 262144;
  file: File;
  observer: Observer<any>;
  send: Function;

  constructor(f: File, o: Observer<any>, s: Function) {
    this.file = f;
    this.observer = o;
    this.send = s;
  }

  receiveCtl(msg: any) : boolean {
    let ctl = msg.ctl;
    if(ctl == 'next') {
      var start = this.chunkSeq * this.chunkSize;
      if(start < this.file.size) {
        var chunk = this.file.slice(start, start + this.chunkSize);
        const reader = new FileReader();
        reader.onload = () => {
          this.send({
            type: "upload",
            uploaduid: this.uploaduid,
            sequence: this.chunkSeq,
            data: reader.result
          });
          this.chunkSeq++;
          const prog = Math.round(100 * start / this.file.size);
          this.observer.next({type:"progress", value: prog});
        }
        reader.readAsDataURL(chunk);
      } else {
        this.send({
          type: "upload",
          uploaduid: this.uploaduid,
          complete: true
        });
        this.observer.next({type:"saving", value: 0});
      }
      return false;
    } else if(ctl == 'wait') {
      this.observer.next({type:"saving", value: msg.progress ?? 0});
      return false;
    } else if(ctl == 'error') {
      this.observer.error(msg.error);
      return true;
    } else if(ctl == 'result') {
      this.observer.next({type:"result", result: msg.result});
      this.observer.complete();
      return true;
    }
    return true;
  }
}

class Request {
  observer: Observer<any>;
  service: string;
  tag?: string;
  start: number;
  end?: number;
  lastevent: number;
  waitingserver: number;
  waitingclient: number;

  constructor(o: Observer<any>, s: string, t?: string) {
    this.observer = o;
    this.service = s;
    this.tag = t;
    this.start = (new Date()).getTime();
    this.lastevent = this.start;
    this.waitingserver = 0;
    this.waitingclient = 0;
  }

  event(type: string) {
    let now = (new Date()).getTime();
    let dur = now - this.lastevent;
    if(type == 'receiveserver') {
      this.waitingserver += dur;
    } else if(type == 'completeclient') {
      this.waitingclient += dur;
    }
    this.lastevent = now;
  }
}

@Injectable({
  providedIn: 'root'
})
export class ClientWSService {
  public deviceId: string;
  public baseUrl?: string;
  public path?: string;
  public websocket: any;
  public stateObservers: Observer<any>[] = [];
  public statsObservers: Observer<any>[] = [];
  public objectUpdateObservers: Observer<any>[] = [];
  public notificationObservers: Observer<any>[] = [];
  public userUpdateObservers: Observer<any>[] = [];
  public chatObservers: Observer<any>[] = [];
  public clientPingObservers: Observer<String>[] = [];
  public requestQueue: Request[] = [];
  public requests: {[key: string]: Request} = {};
  public requestHistory: Request[] = [];
  public uploads: any = {};
  public uniqueObjectSubscriptions: any[] = [];
  public filterObjectSubscriptions: any = {};
  public subscriptionSequence: number = 0;
  public connected: boolean = false;
  public versions: any = {};
  public heartbeatFreq: number = 0;
  public lastReceive: number = 0;
  public livenessTimeout: number = 60000;

  constructor(
    private securityService: SecurityService,
    private logService: LogService,
    private platform: Platform
  ) {
    let localDeviceId = localStorage.getItem("rbdeviceid");
    if(localDeviceId == null) {
      this.deviceId = UUID.UUID();
      localStorage.setItem("rbdeviceid", this.deviceId);
    } else {
      this.deviceId = localDeviceId;
    }
    this.securityService.observeToken().subscribe(accessToken => this.updateToken(accessToken));
  }

  get url() : string|undefined {
    if(this.baseUrl != null) {
      let u = this.baseUrl.replace('http:', 'ws:').replace('https:', 'wss:') + '/' + this.path;
      u = u + '?firebus-timezone=' + Intl.DateTimeFormat().resolvedOptions().timeZone;
      u = u + '&wscangzip=true';
      return u;
    }
  }

  initWebsocket() : Observable<boolean> {
    if(this.path != null && this.path != "" && this.websocket == null) {
      this.initWebsocketSubscribe();
    }
    return this.getStateObservable();
  }

  initWebsocketSubscribe() {
    if(this.url != null) {
      this.securityService.checkToken().subscribe({
        next:() => {
          this.websocket = new WebSocket(this.url!);
          this.websocket.addEventListener("open", () => this.opened());
          this.websocket.addEventListener("message", (event: any) => this.receive(event));
          this.websocket.addEventListener("error", (event: any) => this.error(event));
          this.websocket.addEventListener("close", (event: any) => this.closed(event));
        },
        error: (err) => {
          setTimeout(() => {this.initWebsocketSubscribe()}, 1000);
        }
      });
    }
  }

  opened() {
    this.heartbeatFreq = 500;
    this.lastReceive = (new Date()).getTime();
    this.heartbeat();
  }

  async receive(event: any) {
    try {
      this.lastReceive = (new Date()).getTime();
      if(this.connected == false) {
        this.connected = true;
        this.logService.info("WS Connection Open");
        this.sendUnsentSubscriptionRequests();
        this.sendDeviceInfo();
        this.heartbeatFreq = 10000;
        this.publishState();
      }
      let data = event.data;
      let msg = null;
      if(typeof data == 'string') {
        msg = JSON.parse(data);
      } else {
        const arrayBuffer = await data.arrayBuffer();
        const uint8Array = new Uint8Array(arrayBuffer);
        let str = pako.ungzip(uint8Array, { to: 'string' });
        msg = JSON.parse(str);
      }

      if(msg.type == 'objectupdate') {
        this.objectUpdateObservers.forEach((observer) => observer.next(msg.object || msg.objects));
      } else if(msg.type == 'subscribed') {
        msg.list.forEach((item: any) => this.confirmSubscription(item));
      } else if(msg.type == 'notification') {
        this.notificationObservers.forEach((observer) => observer.next(msg.notification))
      } else if (msg.type == 'userupdate') {
        this.userUpdateObservers.forEach((observer) => observer.next(msg.update))
      } else if(msg.type == 'serviceresponse' || msg.type == 'serviceerror') {
        let request = this.requests[msg.requid];
        if(request != null) {
          request.event("receiveserver");
          if(msg.type == 'serviceresponse') {
            request.observer.next(msg.response);
            request.observer.complete();
            request.event("completeclient");
          } else if(msg.type == 'serviceerror') {
            request.observer.error(msg.error);
          }
          this.addtoHistory(request);
          delete this.requests[msg.requid];
          this.publishStats();
        }
      } else if(msg.type == 'streamdata' || msg.type == 'streamcomplete' || msg.type == 'streamerror') {
        let request = this.requests[msg.requid];
        if(request != null) {
          request.event("receiveserver");
          if(msg.type == 'streamdata') {
            request.observer.next(msg.data);
            request.event("completeclient");
            this.send({
              type:"streamnext",
              requid: msg.requid
            });
          } else {
            if(msg.type == 'streamcomplete') {
              request.observer.complete();
            } else if(msg.type == 'streamerror') {
              request.observer.error(msg.error);
            }
            this.addtoHistory(request);
            delete this.requests[msg.requid];
            this.publishStats()
          }
        }
      } else if(msg.type == 'uploadctl') {
        let upload: Upload = this.uploads[msg.uploaduid];
        if(upload != null) {
          let done = upload.receiveCtl(msg);
          if(done) delete this.uploads[msg.uploaduid];
        }
      } else if(msg.type == 'serverkeepalive') {
        this.send({type:"clientisalive"});
        this.logService.debug("WSS Received serverkeepalive")
      } else if(msg.type == 'chatupdate') {
        this.chatObservers.forEach((observer) => observer.next(msg.data));
      } else if(msg.type == 'versions') {
        this.versions = msg.versions;
      } else if(msg.type == 'clientpong') {
        this.clientPingObservers.forEach((observer) => observer.next(msg.username))
      }
    } catch(err) {
      this.logService.error('WS receive error : ' + err);
    }
  }

  error(error: String) {

  }

  closed(event: any) {
    if(this.websocket == null && this.connected == false) return;
    if(this.connected) {
      this.heartbeatFreq = 0;
      this.connected = false;
      this.websocket = null;
      this.uniqueObjectSubscriptions.forEach(item => item.sent = false);
      Object.values(this.filterObjectSubscriptions).forEach((item: any) => {
        item.senttime = 0;
        item.confirmed = false;
      });
      this.logService.info("WSS Connection closed");
      this.publishState();
      let lostRequests = Object.values(this.requests);
      this.requests = {};
      lostRequests.forEach(request => request.observer.error(CONNECTION_LOST));
      this.publishStats();
    }
    setTimeout(() => {this.initWebsocketSubscribe()}, 1000);
  }

  send(data: any) {
    if(this.websocket != null) {
      try {
        this.websocket.send(JSON.stringify(data));
        this.publishStats()
      } catch(error) {
        this.logService.error("WS send error: " + error);
        this.closed(null);
      }
    }
  }

  heartbeat() {
    if(this.heartbeatFreq > 0) {
      if(this.connected && this.lastReceive > 0 && (new Date()).getTime() - this.lastReceive > this.livenessTimeout) {
        this.logService.info("WSS No server activity, forcing reconnect");
        this.lastReceive = 0;
        if(this.websocket != null) {
          try {
            this.websocket.close();
          } catch(error) {
            this.logService.error("WS close error: " + error);
          }
        }
      } else {
        this.send({type:"heartbeat"});
        this.sendUnsentSubscriptionRequests();
      }
      setTimeout(() => {
        this.heartbeat();
      }, this.heartbeatFreq);
    }
  }

  sendDeviceInfo() {
    this.send({
      type:"clientinfo",
      data:{
       deviceid: this.deviceId,
       devicemodel: this.platform.BLINK ? "blink" : this.platform.EDGE ? "edge" : this.platform.FIREFOX ? "firefox" : this.platform.SAFARI ? "safari" : this.platform.TRIDENT ? "trident" : this.platform.WEBKIT ? "webkit" : "unknown",
       appversion: packageJson.version,
       os: "web",
       screensize: window.innerWidth + "x" + window.innerHeight ,

      }
    });
  }

  sendUserUpdate(update: any) {
    this.send({
      type: "userupdate",
      update: update
    })
  }

  /**
   * Sends the subscriptions the server does not have yet:
   * - object subscriptions not sent on this connection
   * - filter subscriptions not confirmed by the server, again every SUBSCRIPTION_RETRY until they are
   */
  sendUnsentSubscriptionRequests() {
    if(!this.connected) return;
    let now = (new Date()).getTime();
    let subreq:any = {type: "subscribe", list: []};
    this.uniqueObjectSubscriptions.forEach(item => {
      if(item.sent == false) {
        subreq.list.push({"objectname": item.objectname, "uid": item.uid});
        item.sent = true;
      }
    });
    Object.keys(this.filterObjectSubscriptions).forEach(key => {
      let item = this.filterObjectSubscriptions[key];
      if(item.confirmed == false && now - item.senttime >= SUBSCRIPTION_RETRY) {
        subreq.list.push({"objectname": item.objectname, "filter": item.filter, "id": key, "seq": item.seq});
        item.senttime = now;
      }
    });
    if(subreq.list.length > 0) this.send(subreq);
  }

  private confirmSubscription(confirmation: any) {
    let item = this.filterObjectSubscriptions[confirmation.id];
    if(item != null && item.seq == confirmation.seq) item.confirmed = true;
  }

  getStateObservable() : Observable<any>  {
    return new Observable<any>((observer) => {
      this.stateObservers.push(observer);
    });
  }

  getStatsObservable() : Observable<any>  {
    return new Observable<any>((observer) => {
      this.statsObservers.push(observer);
    });
  }

  getObjectUpdateObservable() : Observable<any>  {
    return new Observable<any>((observer) => {
      this.objectUpdateObservers.push(observer);
    });
  }

  getNotificationObservable() : Observable<any>  {
    return new Observable<any>((observer) => {
      this.notificationObservers.push(observer);
    });
  }

  getUserUpdateObservable() : Observable<any>  {
    return new Observable<any>((observer) => {
      this.userUpdateObservers.push(observer);
    });
  }

  getChatObservable() : Observable<any> {
    return new Observable<any>((observer) => {
      this.chatObservers.push(observer);
    })
  }

  isConnected() : Boolean {
    return this.connected;
  }

  getPendingRequestCount(): number {
    return Object.keys(this.requests).length;
  }

  subscribeToUniqueObjectUpdate(objectname: string, uid: string) {
    this.uniqueObjectSubscriptions.push({objectname: objectname, uid: uid, sent:false});
    //this.logService.debug(`ClientWS: Subscribing to object ${objectname}:${uid}`);
  }

  //Sent at once and not with the next receipt, so that nothing created while the data is loading is missed
  subscribeToFilterObjectUpdate(object: String, filter: any, id: string) {
    let current = this.filterObjectSubscriptions[id];
    if(current == null || current.objectname != object || ValueComparator.notEqual(current.filter, filter)) {
      this.filterObjectSubscriptions[id] = {objectname: object, filter: filter, seq: ++this.subscriptionSequence, senttime: 0, confirmed: false};
      this.sendUnsentSubscriptionRequests();
    }
  }

  clearSubscriptions() {
    this.uniqueObjectSubscriptions = [];
    this.filterObjectSubscriptions = {};
    if(this.connected) {
      this.send({type: "unsubscribe"});
    }
  }

  addtoHistory(req: Request) {
    let now = (new Date()).getTime();
    let mark = now - 60000;
    this.requestHistory = this.requestHistory.filter(r => r.start > mark);
    req.end = now;
    this.requestHistory.push(req);
  }

  requestService(service: string, request: any, timeout: number, tag?: string) : Observable<any> {
    if(this.connected) {
      return new Observable((observer) => {
        let ruid = UUID.UUID();
        this.requests[ruid] = new Request(observer, service, tag);
        this.send({
          type:"servicerequest",
          servicename: service,
          requid: ruid,
          request: request,
          timeout: timeout
        });
      });
    } else {
      return throwError(() => CONNECTION_LOST);
    }
  }

  requestStream(service: string, request: any, autoNext: boolean, tag?: string) : Observable<any> {
    if(this.connected) {
      return new Observable((observer) => {
        let ruid = UUID.UUID();
        this.requests[ruid] = new Request(observer, service, tag);
        this.send({
          type:"streamrequest",
          servicename: service,
          requid: ruid,
          request: request,
          autonext: autoNext
        });
      });
    } else {
      return throwError(() => CONNECTION_LOST);
    }
  }

  upload(file: File, object?: string, uid?: string) : Observable<number> {
    if(this.connected) {
      return new Observable((observer) => {
        let upload = new Upload(file, observer, (data:any) => this.send(data));
        this.uploads[upload.uploaduid] = upload;
        this.send({
          type:"upload",
          uploaduid: upload.uploaduid,
          request: {
            filename: file.name,
            filesize: file.size,
            mime: file.type,
            object: object,
            uid: uid
          }
        });
      })
    } else {
      throw "Web socket not connected";
    }
  }

  updateToken(token: string)  {
    if(this.connected) {
      this.send({
        type:"tokenupdate",
        token: token
      });
    }
  }

  get consoletext(): string[] {
    let ret = this.requestHistory.map(r => r.service + (r.tag != null ? " [" + r.tag + "]: " : ":") + (r.start % 100000) + " -> " + (r.end!) % 100000 + " (" + (r.end! - r.start) + "ms, " + r.waitingserver + "s/" + r.waitingclient + "c)");
    ret = ret.concat(ret, Object.values(this.requests).map(r => r.service + (r.tag != null ? " [" + r.tag + "]: " : ":") + (r.start % 100000)));
    return ret;
  }

  publishState() {
    this.stateObservers.forEach((observer) => observer.next({
      connected: this.connected
    }));
  }

  publishStats() {
    this.statsObservers.forEach((observer) => observer.next({
      pendingrequests: this.getPendingRequestCount()
    }));
  }
}
