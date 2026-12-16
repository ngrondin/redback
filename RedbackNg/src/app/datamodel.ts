import { DataService } from './services/data.service';
import { DeferredFetchService } from './services/deferred-fetch.service';
import { RbDatasetComponent } from './rb-dataset/rb-dataset.component';
import { ValueComparator } from './helpers';
import { NotificationService } from './services/notification.service';
import { FileService } from './services/file.service';
import { LogService } from './services/log.service';
import { AppInjector } from './injector';
import { RbSetComponent } from './abstract/rb-set';
import { RbComponent } from './abstract/rb-component';

export const RELATED_LOADING = Symbol('RelatedLoading');

export class ObjectResp {
    objects?: object;
}

export class RbObjectTransaction {
    objects: RbObject[] = [];
}

export class RbObject {
    objectname: string;
    uid: string;
    domain: string;
    lastupdate?: number;
    data: any = {};
    related: any = {};
    validation: any = {};
    loadingRelated: any = [];
    pendingRelated: string[] = [];
    updatedAttributes: any = [];
    deleted: boolean = false;
    dataService: DataService;
    deferredFetch: DeferredFetchService;
    logService: LogService;
    lastUpdated?: number;
    datasets: RbDatasetComponent[] = [];
    
    constructor(json: any) {
        this.dataService = AppInjector.get(DataService);
        this.deferredFetch = AppInjector.get(DeferredFetchService);
        this.logService = AppInjector.get(LogService);
        this.uid = json.uid;
        this.objectname = json.objectname;
        this.domain = json.domain;
        this.updateFromJSON(json);
    }

    updateFromJSON(json: any) {
        if(json.ts >= (this.lastUpdated ?? 0)) {
            const inData: any = json.data;
            let changes = [];
            
            if(json.deleted == true) {
                this.deleted = true;
                changes.push("_deleted");
            } else {
                for(const attribute in json.data) {
                    if(json.validation != null && json.validation[attribute] != null) {
                        this.validation[attribute] = json.validation[attribute];
                    }
        
                    if(ValueComparator.notEqual(this.data[attribute], json.data[attribute])) {
                        changes.push(attribute);
                        this.data[attribute] = json.data[attribute];
                        if((this.validation[attribute] != null && this.validation[attribute].related != null) || this.related[attribute] !== undefined) {
                            this.related[attribute] = null;
                        } 
                    }
        
                    if(json.related != null && json.related[attribute] != null) {
                        let related = this.dataService.receive(json.related[attribute]);
                        if(this.related[attribute] != related) {
                            this.related[attribute] = related;
                            changes.push(attribute);
                        }
                    }
                }    
            }

            if(json.validation != null) {
                this.validation._candelete = json.validation._candelete;
                this._linkMissingRelated();
            }
    
            if(changes.length > 0) {
                this.updatedAttributes = [];
                this._adviseSetsOfChange();
            }

            this.lastUpdated = json.ts;
        } else {
            this.logService.debug(`RbObject ${this.objectname}:${this.uid}: Update rejected, came in late`);
        }
    }

    _linkMissingRelated() {
        for(const attribute in this.data) {
            if(this.validation[attribute] != null && this.validation[attribute].related != null && this.related[attribute] == null && this.data[attribute] != null) {
                let relatedRule = this.validation[attribute].related;
                if(relatedRule != null && relatedRule.uiresolve != false) {
                    let dataValue = this.data[attribute];
                    let isArray = Array.isArray(dataValue);
                    let isMap = !isArray && typeof dataValue === 'object';
                    let values = isArray ? dataValue : isMap ? dataValue : [dataValue];
                    for(var [key, value] of Object.entries(values)) {
                        if(value == null) continue;
                        let relatedObject: RbObject | null = null;
                        let uid: string | null = null;
                        let filter: any = null;
                        if(relatedRule.link == 'uid') {
                            uid = value as string;
                            relatedObject = this.dataService.get(relatedRule.object, uid);
                        } else {
                            filter = {...(relatedRule.listfilter != null ? relatedRule.listfilter : {})};
                            filter[relatedRule.link] = value;
                            relatedObject = this.pickRelated(relatedRule, filter);
                        }
                        if(relatedObject != null) {
                            let cachedKey = attribute + '\u0000' + (isMap ? key : '') + '\u0000' + JSON.stringify(value);
                            let cachedIndex = this.pendingRelated.indexOf(cachedKey);
                            if(cachedIndex > -1) this.pendingRelated.splice(cachedIndex, 1);
                            this.linkRelated(attribute, key, relatedObject, isArray, isMap);
                        } else {
                            let dedupKey = attribute + '\u0000' + (isMap ? key : '') + '\u0000' + JSON.stringify(value);
                            if(this.pendingRelated.indexOf(dedupKey) == -1) {
                                this.pendingRelated.push(dedupKey);
                                const _value = value;
                                let callback = (object: RbObject | null, confirmedMissing: boolean) : boolean => {
                                    //this.logService.info("Doing callback for object " + this.objectname + "." + this.uid + " attribute " + attribute);
                                    let dropKey = () => { this.pendingRelated = this.pendingRelated.filter((k: string) => k != dedupKey); };
                                    if(this.deleted) return true;
                                    if(confirmedMissing || object == null) {
                                        dropKey();
                                        this._finishRelatedLoading(attribute);
                                        return true;
                                    }
                                    let current = this.data[attribute];
                                    let stillWanted = isMap ? (current != null && current[key] == _value) : (Array.isArray(current) ? current.indexOf(_value) > -1 : current == _value);
                                    if(!stillWanted) {
                                        dropKey();
                                        this._finishRelatedLoading(attribute);
                                        return true;
                                    }
                                    let target: RbObject | null = object;
                                    if(relatedRule.link == 'uid') {
                                        let cached = this.dataService.get(relatedRule.object, object.uid);
                                        if(cached == null) return false;
                                        target = cached;
                                    } else {
                                        target = this.pickRelated(relatedRule, filter);
                                        if(target == null) return false;
                                    }
                                    dropKey();
                                    //this.logService.info("Linking related for object " + this.objectname + "." + this.uid + "." + attribute + " to " + target.objectname + "." + target.uid);
                                    this.linkRelated(attribute, key, target, isArray, isMap);
                                    return true;
                                };
                                if(uid != null) this.deferredFetch.enqueue(relatedRule.object, uid, callback);
                                else this.deferredFetch.enqueueList(relatedRule.object, filter, callback);
                            }
                            if(this.loadingRelated.indexOf(attribute) == -1) this.loadingRelated.push(attribute);
                        }
                    }
                }
            }
        }
    }

    pickRelated(relatedRule: any, filter: any) : RbObject | null {
        let options = this.dataService.list(relatedRule.object, filter);
        let best: RbObject | null = null;
        let bestPoints = 0;
        for(let option of options) {
            let points = option.domain == this.domain ? 3 : option.domain == 'root' ? 1 : 2;
            if(points > bestPoints) {
                bestPoints = points;
                best = option;
            }
        }
        return best;
    }

    linkRelated(attribute: string, key: string, relatedObject: RbObject, isArray: boolean, isMap: boolean) {
        if(isArray) {
            if(this.related[attribute] == null) this.related[attribute] = [];
            if(this.related[attribute].indexOf(relatedObject) == -1) this.related[attribute].push(relatedObject);
        } else if(isMap) {
            if(this.related[attribute] == null) this.related[attribute] = {};
            this.related[attribute][key] = relatedObject;
        } else {
            this.related[attribute] = relatedObject;
        }
        this._finishRelatedLoading(attribute);
    }

    _finishRelatedLoading(attribute: string) {
        let stillPending = this.pendingRelated.some((k: string) => k.indexOf(attribute + '\u0000') == 0);
        if(!stillPending) {
            let index = this.loadingRelated.indexOf(attribute);
            if(index > -1) {
                this.loadingRelated.splice(index, 1);
                this._adviseSetsOfChange();
            }
        }
    }

    refresh() {
        this.dataService.fetch(this.objectname, this.uid).subscribe((obj) => {});
    }

    get(attr: string) : any {
        let ret: any = null;
        if(attr != null) {
            if(attr == 'uid') {
                ret = this.uid;
            } else if(attr.indexOf('.') == -1) {
                ret = this.data[attr];
            } else {
                let base = attr.substring(0, attr.indexOf('.'));
                if(this.related[base] != null && !Array.isArray(this.related[base])) {
                    let rest = attr.substring(attr.indexOf('.') + 1);
                    ret = this.related[base].get(rest);
                } else if(this.loadingRelated.includes(base)) {
                    ret = RELATED_LOADING;
                } else if(this.data[base] != null && typeof this.data[base] == 'object') {
                    let parts = attr.split(".");
                    let cur = this.data[base];
                    for(let i = 1; i < parts.length && cur != null; i++) {
                        cur = cur[parts[i]];
                    }
                    ret = cur;
                }
            }
        }
        if(typeof ret == 'undefined') ret = null;
        return ret;
    }

    getRelated(attr: string) : RbObject | null {
        let ret: RbObject | null = null;
        if(attr != null) {
            if(attr.indexOf('.') == -1) {
                ret = this.related[attr];
            } else {
                let firstRelated = this.related[attr.substring(0, attr.indexOf("."))];
                if(firstRelated != null && !Array.isArray(firstRelated)) {
                    ret = firstRelated.getRelated(attr.substring(attr.indexOf(".") + 1));
                }
            }
        }
        if(typeof ret == 'undefined') ret = null;
        return ret;        
    }
    
    canEdit(attribute: string) : boolean {
        return (this.validation != null && this.validation[attribute] != null && this.validation[attribute].editable == true);
    }

    canDelete() : boolean {
        return (this.validation != null && this.validation._candelete == true);
    }

    setValue(attribute: string, value: any, tx?: RbObjectTransaction) {
        let ret = this._setValueAndRelated(attribute, value, null);
        this._afterSetValue(ret, tx);
    }

    setValues(map: any, tx?: RbObjectTransaction) {
        this.setValuesAndRelated(map, null, tx);
    }

    setValueAndRelated(attribute: string, value: any, related: RbObject, tx?: RbObjectTransaction) {
        let ret = this._setValueAndRelated(attribute, value, related);
        this._afterSetValue(ret, tx);
    }

    setValuesAndRelated(valueMap: any, relatedMap: any, tx?: RbObjectTransaction) {
        let ret: boolean = false;
        for(let key of Object.keys(valueMap)) {
            let val = valueMap[key];
            let rel = relatedMap != null ? relatedMap[key] : null
            ret = this._setValueAndRelated(key, val, rel) || ret;
        }
        this._afterSetValue(ret, tx);
    }    

    _setValueAndRelated(attribute: string, value: any, related: RbObject | null) : boolean {
        if(attribute == 'uid') {
            if(this.uid == null) {
                this.uid = value;
                this.dataService.create(this.objectname, this.uid, this.data).subscribe(val => {});
            }
        } else if(this.validation[attribute] != null && this.validation[attribute].editable == true) {
            this.data[attribute] = value;
            this.related[attribute] = related;
            if(this.updatedAttributes.indexOf(attribute) == -1) this.updatedAttributes.push(attribute);
            return true;
        }
        return false;
    }

    _afterSetValue(updated: boolean, tx?: RbObjectTransaction) {
        if(updated) {
            this._adviseSetsOfChange();
            if(tx == null) {
                this.dataService.pushToServer(this);
            } else {
                tx.objects.push(this);
            }           
        }
    }

    _adviseSetsOfChange() {
        let sets = [...this.datasets]; // this is because while calling the datasets, these can actually remove themselves which mutates the list
        for(let set of sets) {
            set.objectUpdated(this);
        }
    }    

    simplify() : string {
        let str: string = "";
        let o: any = {
            "objectname": this.objectname,
            "uid": this.uid,
            "data": this.data,
            "related":{}
        };
        for(let a of Object.keys(this.related)) {
            o.related[a] = this.related[a] != null ? this.related[a].simplify() : null;
        }
        return o;
    }

    addSet(set: RbDatasetComponent) {
        if(this.datasets.indexOf(set) == -1) {
            this.datasets.push(set);
        }
    }

    removeSet(set: RbDatasetComponent) {
        let index = this.datasets.indexOf(set);
        if(index > -1) {
            this.datasets.splice(index);
        }
    }

}


export class RbFile {
    fileUid: string;
    relatedObject: string;
    relatedUid: string;
    fileName: string;
    mime: string;
    thumbnail: string;
    username: string;
    date: Date;

    constructor(json: any, fs: FileService) {
        this.fileUid = json.fileuid;
        this.relatedObject = json.relatedobject;
        this.relatedUid = json.relateduid;
        this.fileName = json.filename;
        this.mime = json.mime;
        this.thumbnail = json.thumbnail;
        this.username = json.username;
        this.date = new Date(json.date);
    }
}


export class RbAggregate {
    objectname: string;
    dimensions: any;
    metrics: any;
    related: any;
    dataService: DataService;

    constructor(json: any, ds: DataService) {
        this.objectname = json.objectname;
        this.dimensions = json.dimensions;
        this.metrics = json.metrics;
        this.related = json.related != null ? json.related : {};
        this.dataService = ds;
        if(json.related != null) {
            for(const attribute in json.related) {
                this.related[attribute] = this.dataService.receive(json.related[attribute]);
            }
        }
    }

    getDimension(attr: string) : any {
        if(attr != null) {
            if(attr.indexOf('.') == -1) {
                return this.dimensions[attr];
            } else {
                let relationship = attr.substring(0, attr.indexOf('.'));
                let finalattr = attr.substring(attr.indexOf('.') + 1);
                if(this.related[relationship] != null) {
                    return this.related[relationship].data[finalattr];
                } else {
                    return null;
                }
            }
        } else {
            return null;
        }
    }

    getMetric(metric: string) : any {
        if(metric != null) {
            return this.metrics[metric];
        } else {
            return null;
        }        
    }

}


export class RbNotification {
    process: string;
    pid: string;
    code: string;
    type: string;
    label: string;
    message: string;
    contextlabel: string;
    actions: RbNotificationAction[] = [];
    data: any;
    notificationService: NotificationService;

    constructor(json: any, ns: NotificationService) {
        this.notificationService = ns;
        this.process = json.process;
        this.pid = json.pid;
        this.code = json.code;
        this.type = json.type;
        this.label = json.label;
        this.message = json.message;
        this.contextlabel = json.contextlabel;
        this.data = json.data;
        if(json.actions != null) {
            this.actions = [];
            for(var actionJson of json.actions) {
                this.actions.push(new RbNotificationAction(actionJson));
            }
        }
    }
}

export class RbNotificationAction {
    action: string;
    description: string;
    icon: string;
    confirm: string;
    main: boolean;

    constructor(json: any) {
        this.action = json.action;
        this.description = json.description;
        this.icon = json.icon;
        this.confirm = json.confirm;
        this.main = json.main;
    }
}


export class XY {
    x: number;
    y: number;

    constructor(a: number, b: number) {
        this.x = a;
        this.y = b;
    }
}

export class Time {
    hours: number = 0;
    minutes: number = 0;
    seconds: number = 0;
    nano: number = 0;
    zoneId: string = 'UTC';

    constructor(iso?: string) {
        if(iso != null) {
            let str: string = iso;
            let timeStr: string | null = null;
            this.zoneId = Intl.DateTimeFormat().resolvedOptions().timeZone;
            if(str.startsWith("T")) str = str.substring(1);
            let pos1: number = str.indexOf("[");
            let pos2: number = str.indexOf("]");
            let pos3: number = str.indexOf("+");
            if(pos3 == -1) pos3 = str.indexOf("-");
            if(pos3 == -1) pos3 = str.indexOf("Z");
            
            if(pos1 == -1 && pos2 == -1 && pos3 == -1) {
                timeStr = str;
            } else if(pos1 > -1 && pos2 > -1 && pos3 == -1) {
                timeStr = str.substring(0, pos1).trim();
                this.zoneId = str.substring(pos1 + 1, pos2);
            } else if(pos1 == -1 && pos2 == -1 && pos3 > -1) {
                timeStr = str.substring(0, pos3).trim();
                this.zoneId = str.substring(pos3);
            } 
            if(timeStr != null) {
                let timeParts: string[] = timeStr.split(":");
                if(timeParts.length > 0)
                    this.hours = Number.parseInt(timeParts[0]); 
                if(timeParts.length > 1)
                    this.minutes = Number.parseInt(timeParts[1]); 
                if(timeParts.length > 2) {
                    if(timeParts[2].indexOf(".") > -1) {
                        let subParts: string[] = timeParts[2].split("\\.");
                        this.seconds = Number.parseInt(subParts[0]); 
                        this.nano = Number.parseInt(subParts[1]) * Math.pow(10, (9 - subParts[1].length)); 
                    } else {
                        this.seconds = Number.parseInt(timeParts[2]); 
                        this.nano = 0;
                    }
                }
            }
        } else {
            let dt = new Date();
            this.hours = dt.getHours();
            this.minutes = dt.getMinutes();
            this.seconds = dt.getSeconds();
            this.nano = 0;
            this.zoneId = Intl.DateTimeFormat().resolvedOptions().timeZone;
        }
    }

    public getHours(): number {
        return this.hours;
    }

    public getMinutes(): number {
        return this.minutes;
    }

    public getSeconds(): number {
        return this.seconds;
    }

    public setHours(h: number) {
        this.hours = h;
    }

    public setMinutes(m: number) {
        this.minutes = m;
    }

    public setSeconds(s: number) {
        this.seconds = s;
    }

    public atDate(date: Date) : Date {
        let inputDate = new Date(date.getTime());
        inputDate.setMilliseconds(0);
        let tempDate = new Date(inputDate.toLocaleString("en-US", {timeZone: this.zoneId}));
        tempDate.setMilliseconds(0);
        var diff = inputDate.getTime() - tempDate.getTime();
        tempDate.setHours(this.hours);
        tempDate.setMinutes(this.minutes);
        tempDate.setSeconds(this.seconds);
        tempDate.setMilliseconds(this.nano / 1000000);
        var outputDate = new Date(tempDate.getTime() + diff);
        return outputDate;
    }

    public toString(): string {
        let str = "T";
        str = str + this.hours.toString().padStart(2, '0');
        str = str + ":";
        str = str + this.minutes.toString().padStart(2, '0');
        str = str + ":";
        str = str + this.seconds.toString().padStart(2, '0');
        if(this.nano > 0) {
            str = str + ".";
			if((this.nano / 1000000) - Math.floor(this.nano / 1000000) == 0) {
                str = str + (this.nano / 1000000).toString().padStart(3, "0");
            } else if((this.nano / 1000) - Math.floor(this.nano / 1000) == 0) {
                str = str + (this.nano / 1000).toString().padStart(6, "0");
			} else {
                str = str + (this.nano).toString().padStart(9, "0");
			}
        }
        str = str + "[";
        str = str + this.zoneId;
        str = str + "]";
        return str;
    }

}

export class NavigateEvent {
    target?: string;
    domain?: string;
    view?: string;
    objectname?: string; //When the target view is not known, it can be looked up based on the objectname
    tab?: string;
    modal?: string;
    label?: string;
    reset?: boolean;
    datatargets?: NavigateEventDataTarget[];
    comptargets?: NavigateEventCompTarget[];
}

export class NavigateEventDataTarget {
    datasetid?: string;
    objectname?: string;
    filter?: any;
    search?: string;
    sort?: any;
    select?: any;
}

export class NavigateEventCompTarget {
    compid?: string;
    data?: any;
}
  
export class NavigateBackData {
    //domain: string;
    view: string;
    tab?: string;
    modal?: string;
    title?: string | null;
    additionalTitle?: string;
    breadcrumbLabel?: string;
    mode?: string;
    dataTargets: NavigateEventDataTarget[];
    compTargets: NavigateEventCompTarget[];
  
    constructor(/*dom: string, */v: string, t?:string, m?: string) {
      //this.domain = dom;
      this.view = v;
      this.tab = t;
      this.modal = m;
      this.title = null;
      this.dataTargets = [];
      this.compTargets = [];
    }

    /*addDataTarget(dt: NavigateEventDataTarget) {
        this.dataTargets.push(dt);
    }*/

    /*addCompTarget(ct: CompTarget) {
        this.compTargets.push(ct);
    }*/

    /*get fulltitle() : string {
        return (this.title != null ? this.title : '') + (this.additionalTitle != null ? (this.title != null ? " - " : "") + this.additionalTitle : "");
    }*/
  
    /*get breadcrumbLabel(): string | null | undefined {
      if(this._breadcrumbLabel != null) {
        return this._breadcrumbLabel;
      } else {
        return this.title; 
      }
    }
  
    set breadcrumbLabel(v: string) {
      this._breadcrumbLabel = v;
    }*/
}

/*export class DataTarget {
    datasetid: string;
    objectname: string;
    filter: any;
    sort: any;
    search: string;
    select: any;
  
    constructor(i: string, o: string, f: any, s: string, so: any, sl: any) {
      this.datasetid = i;
      this.objectname = o
      this.filter = f;
      this.search = s;
      this.sort = so;
      this.select = sl;
    }

    appliesTo(dataset: RbSetComponent) : boolean {
        if(dataset.ignoretarget == true) return false;
        if(this.datasetid != null && this.datasetid != dataset.id) return false;
        if(this.objectname != null && this.objectname != dataset.objectname) return false;
        return true;
    }
}*/

/*export class CompTarget {
    compid: string;
    data: any;
  
    constructor(i: string, d: any) {
      this.compid = i;
      this.data = d;
    }

    appliesTo(comp: RbComponent) : boolean {
        if(this.compid != null && this.compid == comp.id) return true;
        return false;
    }
}*/

export class ChatUser {
    id: string;
    username: string;
    fullname: string;
    available: boolean;

    constructor(json: any) {
        this.id = json.id;
        this.username = json.username;
        this.fullname = json.fullname;
        this.available = json.available;
    }

    get displayName() {
        return this.fullname != null ? this.fullname : this.username;
    }
}

export class ChatMessage {
    id: string;
    date: Date;
    from?: ChatUser;
    body: string;
    readby: ChatUser[];

    constructor(json: any) {
        this.id = json.id;
        this.date = new Date(json.date);
        this.body = json.body;
        this.readby = [];
    }

    get isRead() {
        return this.readby.find(u => u.username == window.redback.username) != null
    }
}

export class Chat {
    id: string;
    name: string;
    owner: string;
    latest: Date;
    users: ChatUser[];
    messages: ChatMessage[];
    unreadCount: number;

    constructor(json: any) {
        this.id = json.id;
        this.name = json.name;
        this.owner = json.owner;
        this.latest = new Date(json.latest);
        this.users = [];
        this.messages = [];
        this.unreadCount = 0;
    }
}
