import { Directive, ElementRef, Input, Pipe, PipeTransform, Renderer2, inject } from "@angular/core";
import { Observer } from "rxjs";
import { AppInjector } from "./app.module";
import { NavigateEvent, RbObject, Time, XY } from "./datamodel";
import { FilterService } from "./services/filter.service";
import { UserprefService } from "./services/userpref.service";
import { RbDatasetComponent } from "./rb-dataset/rb-dataset.component";
import { LogService } from "./services/log.service";

export async function sleep(ms: number) {
    return new Promise<void> ((resolve, reject) => {
        setTimeout(() => resolve(), ms);
    });
}
export class Translator {
    cfg: any;

    constructor(c: any) {
        this.cfg = c;
    }

    get(val: any, selected: boolean) : any {
        if(this.cfg != null) {
            if(this.cfg[val] != null) {
                let item = this.cfg[val];
                if(typeof item == 'object') {
                    if(item['default'] != null && item['selected'] != null) {
                        return item[selected ? 'selected' : 'default'];
                    } else {
                        return item;
                    }
                } else {
                    return item;
                }
            } else {
                return val;
            }
        } else {
            return val;
        }
    }
}

export class InitialsMaker {

    get(val: string): string {
      return InitialsMaker.createInitials(val);
    }

  public static createInitials(input: string): string {
    if (input == "" || input == null) return "-";
    let clean = input.replace(/\s*\([^)]*\)/g, "").toUpperCase();
    let parts = clean.split(" ");
    if (parts.length == 1) {
      return parts[0].substring(0, 1);
    } else {
      return parts[0].substring(0, 1) + parts[parts.length - 1].substring(0, 1);
    }
  }
}

globalThis.InitialsMaker = InitialsMaker;


export class Formatter {
    static months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dev"];
    static userPrefService: UserprefService;

    public static format(val: any, format: string) {
        if(format == 'duration') {
            return this.formatDuration(val);
        } else if(format == 'datetime') {
            return this.formatDateTime(val);
        } else if(format == 'date') {
            return this.formatDate(val);
        } else if(format == 'time') {
            return this.formatTime(val);
        } else if(format == 'currency') {
            return this.formatCurrency(val);
        } else if(format == 'integer') {
            return this.formatInteger(val);
        } else if(format.startsWith('decimal(')) {
            var decimals = parseInt(format.substring(8, format.length - 1));
            return this.formatDecimal(val, decimals);
        } else {
            return val;
        }
    }

    static formatDuration(value: any) {
        if(value != null && !isNaN(value)) {
            let ms = value;
            let years = Math.floor(ms / 31536000000);
            let weeks = Math.floor((ms % 31536000000) / 604800000);
            let days = Math.floor((ms % 604800000) / 86400000);
            let hours = Math.floor((ms % 86400000) / 3600000);
            let minutes = Math.floor((ms % 3600000) / 60000);
            let seconds = Math.floor((ms % 60000) / 1000);
            let milli = Math.floor((ms % 1000));
            let greaterThanMinute = ms > 60000;
            let greaterThanHour = ms > 3600000;
            let val = "";
            if(years != 0)
              val = val + " " + years + "y";
            if(weeks != 0)
              val = val + " " + weeks + "w";
            if(days != 0)
              val = val + " " + days + "d";
            if(hours != 0)
              val = val + " " + hours + "h";
            if(minutes != 0)
              val = val + " " + minutes + "m";
            if(seconds != 0 && !greaterThanHour)
              val = val + " " + seconds + "s";
            if(milli != 0 && !greaterThanMinute)
              val = val + " " + milli + "ms";
            if(ms == 0)
              val = " 0";
            return val.substr(1);
        } else {
            return "";
        }
    }

    static formatDateTime(value: any) : string {
        let str = Formatter.formatDate(value);
        if(str != "") str = str + " ";
        str = str + Formatter.formatTime(value);
        return str;
    }

    static formatDate(value: any) : string {
        let dt = null;
        if(value instanceof Date) dt = value;
        else if(typeof value == 'string' && !isNaN(Date.parse(value))) dt = new Date(value);
        if(dt != null && Formatter.userPrefService?.getGlobalPreferenceValue("timezone") == 'gmt') {
            dt = new Date(dt.getTime() + (dt.getTimezoneOffset() * 60 * 1000));
        }
        let str = "";
        if(dt != null) {
            const dateFormat = Formatter.userPrefService?.getGlobalPreferenceValue("dateformat") ?? "iso";
            if(dateFormat == 'isorev') {
                str =  dt.getDate().toString().padStart(2, "0") + "/" + (dt.getMonth() + 1).toString().padStart(2, "0") + "/" + dt.getFullYear().toString()
            } else if(dateFormat == 'american') {
                str =  (dt.getMonth() + 1).toString().padStart(2, "0") + "/" + dt.getDate().toString().padStart(2, "0") + "/" + dt.getFullYear().toString()
            } else {
                str = dt.getFullYear().toString() + "-" + (dt.getMonth() + 1).toString().padStart(2, "0") + "-" + dt.getDate().toString().padStart(2, "0");
            }
        }
        return str;
    }

    static formatTime(value: any) : string {
        let dt = null;
        if(value instanceof Date) dt = value;
        else if(typeof value == 'string' && !isNaN(Date.parse(value))) dt = new Date(value);
        else if(typeof value == 'string' &&  value.startsWith('T')) dt = (new Time(value)).atDate(new Date());
        if(dt != null && Formatter.userPrefService?.getGlobalPreferenceValue("timezone") == 'gmt') {
            dt = new Date(dt.getTime() + (dt.getTimezoneOffset() * 60 * 1000));
        }
        let str = "";
        if(dt != null) {
            const timeformat = Formatter.userPrefService?.getGlobalPreferenceValue("timeformat") ?? "iso";
            if(timeformat == 'ampm') {
                const hrs = dt.getHours();
                const hrs12 = hrs == 0 ? 12 : hrs > 12 ? hrs - 12 : hrs;
                str = hrs12.toString().padStart(2, "0") + ":" + dt.getMinutes().toString().padStart(2, "0") + (hrs > 12 ? "pm" : "am");
            } else {
                str = dt.getHours().toString().padStart(2, "0") + ":" + dt.getMinutes().toString().padStart(2, "0")
            }
        }
        return str;
    }

    static formatDateTimeCustom(dt: Date, format: string) : string {
        let str = "";
        if(dt != null) {
            str = format;
            str = str.replace('YYYY', dt.getFullYear().toString());
            str = str.replace('YY', (dt.getFullYear() % 100).toString());
            str = str.replace('MMM', Formatter.months[dt.getMonth()]);
            str = str.replace('MM', (dt.getMonth() + 1).toString().padStart(2, "0"));
            str = str.replace('DD', (dt.getDate()).toString().padStart(2, "0"));
            str = str.replace('D', (dt.getDate()).toString());
            str = str.replace('HH', (dt.getHours()).toString().padStart(2, "0"));
            str = str.replace('H', (dt.getHours()).toString());
            str = str.replace('mm', (dt.getMinutes()).toString().padStart(2, "0"));
        }
        return str;
    }

    static formatCurrency(value: number) : string {
        const formatter = new Intl.NumberFormat('en-US', {style: 'currency',  currency: 'USD'});
        return formatter.format(value);
    }

    static formatInteger(value: number) : string {
        if(value == null) return "";
        return Math.round(value).toString();
    }

    static formatDecimal(value: number, decimals: number) : string {
        if(value == null) return "";
        return value.toFixed(decimals);
    }

}

globalThis.Formatter = Formatter;

@Pipe({name: 'rbDate'})
export class RbDatePipe implements PipeTransform {
  transform(value: Date): string {
    return Formatter.formatDate(value);
  }
}

@Pipe({name: 'rbTime'})
export class RbTimePipe implements PipeTransform {
  transform(value: Date): string {
    return Formatter.formatTime(value);
  }
}

export class Converter {
    public static convert(val: any, format: string) {
        if(format == "mstohour" && !isNaN(val)) {
            return val / 3600000;
        } else {
            return val;
        }
    }
}

export class ValueComparator{
    public static notEqual(a: any, b: any): boolean {
        return !this.equal(a, b);
    }

    public static equal(a: any, b: any): boolean {
        if(a == null && b == null) {
            return true;
        } else if(a == null || b == null) {
            return false;
        } else if(typeof a == 'object' && typeof b == 'object') {
            return JSON.stringify(a) == JSON.stringify(b);
        } else if(typeof a == 'object' || typeof b == 'object') {
            return false;
        } else {
            return a == b;
        }
    }

    public static valueCompare(a: any, b: any, key: string, dir: number = 1): number {
        let valA = a[key];
        let valB = b[key];
        if(valA == null) {
          return -1 * dir;
        } else if(valB == null) {
          return 1 * dir;
        } else if(valA > valB) {
          return 1 * dir;
        } else {
          return -1 * dir;
        }
    }

    public static sort(a: any, b: any): number {
        if(a == null) {
            return 1;
        } else if(b == null) {
            return -1
        } else if(!isNaN(a) && !isNaN(b)) {
            return a - b;
        } else {
            return a.toString().localeCompare(b.toString());
        }
    }
}

export class ObserverProxy implements Observer<any> {
    constructor(
        public observer: Observer<any>,
        public callable?: (value: any) => void,
        public errorCallable?: (error: any) => void
    ) {

    }
    closed?: boolean;
    next(value: any) {
        if(this.callable != null) this.callable(value);
        this.observer.next(value);
        this.observer.complete();
    }

    error(error: any) {
        if(this.errorCallable != null) this.errorCallable(error);
        this.observer.error(error);
    }

    complete() {

    }
}

export class Evaluator {
    public static eval(expr: any, object: RbObject, relatedObject?: RbObject, dataset?: RbDatasetComponent) {
        if(expr == null) {
            return null;
        } else if(expr == 'true' || expr == true) {
            return true;
        } else if(expr == 'false' || expr == false) {
            return false;
        } else if(typeof expr == 'string' && !((expr.indexOf("object.") > -1 && object == null) || (expr.indexOf("relatedObject.") > -1 && relatedObject == null))) {
            try {
                return eval(expr);
            } catch(err) {
                return null;
            }
        } else {
            return null;
        }
    }

    public static createFunction(expr: string) : Function {
        try {
            return new Function("object", "relatedObject", "dataset", "return (" + expr + ");");
        } catch(err: any) {
            let logService = AppInjector.get(LogService);
            logService.error("Error creating expression function for '" + expr + "': " + err.message);
            return new Function("object", "relatedObject", "dataset", "return null;");
        }
    }
}

export class Hasher {
    public static hash(value: any) {
        let hash = JSON.stringify(value).split("").reduce(function(a,b){a=((a<<5)-a)+b.charCodeAt(0);return a&a},0);
        return hash;
    }
}

export class HtmlParser {
    private static selfEndedTags = ["br"];

    public static parse(str: string) {
        let ret = this.recparse(str ?? "", 0);
        return ret.nodes;
    }

    private static recparse(str: string, pos: number) {
        let nodes = [];
        while(pos > -1 && pos < str.length) {
            let lastpos = pos;
            pos = str.indexOf("<", pos);
            let text: string = str.substring(lastpos, (pos > -1 ? pos : str.length));
            if(text.length > 0) {
                text = text.replaceAll('\r', '').replaceAll('\n', '').replaceAll('\t', '');
                nodes.push({type:"text", text: text});
            }
            if(pos > -1) {
                lastpos = pos;
                pos = str.indexOf(">", pos);
                if(pos > -1) {
                    let substr = str.substring(lastpos + 1, pos);
                    pos++;
                    if(substr.startsWith("/")) {
                        return {nodes, pos};
                    } else {
                        let selfend = false;
                        if(substr.endsWith("/")) {
                            substr = substr.substring(0, substr.length - 1);
                            selfend = true;
                        }
                        let firstSpacePos = substr.indexOf(" ");
                        let tag = firstSpacePos > -1 ? substr.substring(0, firstSpacePos) : substr;
                        let attrs = firstSpacePos > -1 ? substr.substring(firstSpacePos + 1) : null;
                        let node: any = {type: "tag", tag, attrs, selfend};
                        if(selfend) {
                            //seld ended
                        } else if(this.selfEndedTags.indexOf(tag) > -1) {
                            //implicit self-ended tag
                        } else {
                            let result = this.recparse(str, pos);
                            node['children'] = result.nodes;
                            pos = result.pos;
                        }
                        nodes.push(node);
                    }
                }
            }
        }
        return {nodes, pos};
    }

    public static stringify(nodes: any[], indent = false, baseindent = 0, wraphtml = false) {
        var str = "";
        var basepad = "".padStart(baseindent, "\t");
        for(var node of nodes) {
            if(node.type == 'tag') {
                str = str + basepad + "<" + node.tag;
                str = str + (node.attrs != null ? " " + node.attrs : "");
                str = str + (node.selfend ? "/" : "");
                str = str + ">";
                if(indent) {
                    str = str + "\r\n";
                }
                if( node.children != null && node.children.length > 0) {
                    str = str + this.stringify(node.children, indent, (indent ? baseindent + 1 : 0));
                }
                if(node.selfend == false && this.selfEndedTags.indexOf(node.tag) == -1) {
                    str = str + basepad + "</" + node.tag + ">";
                    if(indent) {
                        str = str + "\r\n";
                    }
                }
            } else if(node.type == 'text') {
                str = str + basepad + node.text;
                if(indent) {
                    str = str + "\r\n";
                }
            }

        }
        if(wraphtml && !(nodes.length == 1 && nodes[0].type == 'tag' && nodes[0].tag == 'html')) {
            str = "<html>" + str + "</html>";
        }
        return str;
    }
}

export class Algos {
  public static intervalMerge(intervals: number[][]): number[][] {
    let merged = [];
    if (intervals.length <= 1) {
      merged = intervals;
    } else {
      intervals.sort((a, b) => a[0] - b[0]);
      merged = [intervals[0]];
      for (let i = 1; i < intervals.length; i++) {
        const current = intervals[i];
        const lastMerged = merged[merged.length - 1];
        if (current[0] <= lastMerged[1]) {
          lastMerged[1] = Math.max(lastMerged[1], current[1]);
        } else {
          merged.push(current);
        }
      }
    }
    return merged;
  }
}

export class FileReferenceResolver {
    public static resolve(htmlStr: string, fileService: string) : string {
        let ret = htmlStr;
        if(ret != null) {
            let pos = -1;
            let marker = "src=\"fileuid:";
            let endMarker = "\"";
            while((pos = ret.indexOf(marker)) > -1) {
                let posend = ret.indexOf(endMarker, pos + marker.length);
                let fileuid = ret.substring(pos + marker.length, posend);
                ret = ret.substring(0, pos) + "src=\"/" + fileService + "?fileuid=" + fileuid + "\"" + ret.substring(posend + 1);
            }
        }
        return ret;
    }
}

@Directive({
    selector: 'iframe'
  })
  export class CachedSrcDirective {

      @Input()
      public get cachedsrc(): string {
          return this.elref.nativeElement.src;
      }
      public set cachedsrc(src: string) {
          if (this.elref.nativeElement.src !== src) {
              this.renderer.setAttribute(this.elref.nativeElement, 'src', src);
          }
      }

      constructor(
          private elref: ElementRef,
          private renderer : Renderer2
          ) { }
  }

export class LinkConfig {
    target: string;
    view: string;
    objectname: string;
    tab: string;
    modal: string;
    reset: boolean;
    datatargets: LinkConfigDataTarget[] = [];
    comptargets: LinkConfigCompTarget[] = [];

    constructor(json: any) {
        this.target = json.target;
        this.view = json.view;
        this.objectname = json.objectname;
        this.tab = json.tab;
        this.modal = json.modal;
        this.reset = json.reset ?? false;
        if(json.attribute != null || json.objectname != null || json.filter != null || json.filtersingleobject != null || json.select != null) { //This is a deprecated notation
            this.datatargets.push({
                attribute: json.attribute,
                objectname: json.objectname,
                datasetid: json.datasetid,
                filter: json.filter,
                filtersingleobject: json.filtersingleobject ?? true,
                sort: json.sort,
                select: json.select
            });
        }
        if(json.datatargets != null) {
            for(var item of json.datatargets) {
                this.datatargets.push({
                    attribute: item.attribute,
                    objectname: item.objectname,
                    datasetid: item.datasetid,
                    filter: item.filter,
                    filtersingleobject: item.filtersingleobject ?? true,
                    sort: item.sort,
                    select: item.select
                });
            }
        }
        this.comptargets = [];
        if(json.comptargets != null) {
            for(var item of json.comptargets) {
                this.comptargets.push({
                    compid: item.compid,
                    data: item.data
                });
            }
        }
    }

    getNavigationEvent(object?: RbObject, dataset?: RbDatasetComponent, extraContext?: any): NavigateEvent {
        let event: NavigateEvent = {
            target: this.target,
            view: this.view,
            tab: this.tab,
            modal: this.modal,
            reset: this.reset,
            datatargets: [],
            comptargets: []
        };
        event.objectname = this.view == null && this.objectname != null ? this.objectname : undefined;
        for(var datatarget of this.datatargets) {
            let objectuid = object != null ? (datatarget.attribute != null ? object.get(datatarget.attribute) : object.uid) : null;
            let filter = null;
            let sort = null;
            let select = null;
            if(datatarget.filter != null) {
                let filterService: FilterService = AppInjector.get(FilterService);
                let rfilter = filterService.resolveFilter(datatarget.filter, object, dataset, undefined, undefined, undefined, extraContext);
                filter = filterService.unresolveFilter(rfilter);  //Unresolving this as the DataSet will resolve it
                sort = datatarget.sort;
            }
            if(datatarget.select != null) {
                let filterService: FilterService = AppInjector.get(FilterService);
                select = filterService.resolveFilter(datatarget.select, object, dataset, undefined, undefined, undefined, extraContext);
            }
            if(datatarget.filter == null && datatarget.select == null) {
                if(datatarget.filtersingleobject == false) {
                    select = {uid: objectuid};
                } else if(datatarget.filtersingleobject == true) {
                    filter = {uid: "'" + objectuid + "'"};
                }
            }
            event.datatargets!.push({objectname: datatarget.objectname, datasetid: datatarget.datasetid, filter: filter, sort: sort, select: select});
        }
        for(var comptarget of this.comptargets) {
            if(comptarget.data != null) {
                let filterService: FilterService = AppInjector.get(FilterService);
                let rData = filterService.resolveFilter(comptarget.data, object, dataset, undefined, undefined, undefined, extraContext);
                event.comptargets?.push({compid: comptarget.compid, data: rData});
            }
        }
        return event;
    }
}

export class LinkConfigDataTarget{
    attribute?: string;
    objectname?: string;
    datasetid?: string;
    filter?: any;
    filtersingleobject?: boolean;
    sort?: any;
    select?: any;
}

export class LinkConfigCompTarget{
    compid?: string;
    data?: any;
}

export class VAEConfig {
    value: string;
    attribute: string;
    expression: string;
    function: Function;

    constructor(input: any) {
      if(input === true || input === false || input === null) {
        this.value = input
      } else if(typeof input === 'object') {
        this.value = input.value;
        this.attribute = input.attribute;
        this.expression = input.expression;
        this.function = input.expression != null ? Evaluator.createFunction(input.expression) : undefined;        
      }
    }

    getValue(object: RbObject): any {
        let val: any = null;
        if(this.value != null) {
            val = this.value;
        } else if(this.attribute != null) {
            val = object != null ? object.get(this.attribute) : null;
        } else if(this.function != null) {
            try {
                val = this.function(object, null, null);
            } catch(error) {
                let logService = AppInjector.get(LogService);
                logService.error("Error in expression '" + this.expression + "': " + error.message);
                val = null;
            }
        }
        return val;
    }
}

export class ColorConfig extends VAEConfig {
    map: any;

    constructor(json: any) {
        super(json);
        this.map = json.map;
    }

    getColor(object: RbObject): string {
        let val = this.getValue(object);
        if(this.map != null) {
            val = this.map[val];
        }
        return val;
    }
}

export class ColorTool {

    public static decode(str: string): number[] {
        if(str == null) return null;
        if(!str.startsWith("#") && str.length != 7) return null;
        const cleanedHex = str.startsWith("#") ? str.slice(1) : str;
        const bigint = parseInt(cleanedHex, 16);
        const r = (bigint >> 16) & 255;
        const g = (bigint >> 8) & 255;
        const b = bigint & 255;
        return [r, g, b];
    }

    public static encode(values: number[]): string {
        if(values.length == 3) {
            const bigint = (values[0] << 16) + (values[1] << 8) + values[2];
            const str = "#" + bigint.toString(16).padStart(6, "0");
            return str;
        } else {
            return null;
        }
    }

    public static lightenTo(color: string, intensity: number, spread: number): string {
        let values = ColorTool.decode(color);
        if(values == null) return null;
        let min = Math.min(...values);
        let max = Math.max(...values);
        let initialSpread = max - min;
        let scale = initialSpread > 0 ? spread / initialSpread : 0;
        let targetMin = intensity - spread;
        let newValues = values.map(v => Math.round(targetMin + ((v-min) * scale)));
        let newColor = ColorTool.encode(newValues);
        return newColor;
    }

    public static contrastWith(backcolor: string, dark: string, light: string) {
        let rgb = ColorTool.decode(backcolor);
        if(rgb == null) return dark;
        let intensity = (rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114);
        return intensity > 120 ? dark : light;
    }
}

globalThis.ColorTool = ColorTool;

export class VirtualSelector {
    selectedObject: RbObject = null;
}

export class RecalcPlanner {
    recalc: Function;
    planned: boolean;
    lastRecalc: number;

    constructor(f: Function) {
        this.recalc = f;
        this.planned = false;
        this.lastRecalc = null;
    }

    request() {
        if(this.planned == false) {
            this.planned = true;
            requestAnimationFrame(this.doFrame.bind(this));
        }
    }

    doFrame(ts) {
        const now = Date.now();
        if(this.lastRecalc == null || (this.lastRecalc != null && now - this.lastRecalc > 100)) {
            this.recalc();
            this.lastRecalc = now;
            this.planned = false;
        } else {
            requestAnimationFrame(this.doFrame.bind(this));
        }
    }
}

export class Animator {
  callback: Function;
  start: number;
  total: number;

  constructor(f: Function, ms) {
    this.callback = f;
    this.start = Date.now();
    this.total = ms;
    requestAnimationFrame(this.doFrame.bind(this));
  }

  doFrame(ts) {
    const now = Date.now();
    const progress = Math.min(1, (now - this.start) / this.total);
    this.callback(progress);
    if(progress < 1) {
      requestAnimationFrame(this.doFrame.bind(this));      
    }
  }
}

export class CanvasTool {

    public static drawPolyline(graphctx, startx, starty, startdir, endx, endy, enddir) {
        let sr = new XY(startx + (startdir == 'left' ? -10 : startdir == 'right' ? 10 : 0), starty + (startdir == 'top' ? -10 : startdir == 'bottom' ? 10 : 0));
        let er = new XY(endx + (enddir == 'left' ? -10 : enddir == 'right' ? 10 : 0), endy + (enddir == 'top' ? -10 : enddir == 'bottom' ? 10 : 0));
        let mid1 = new XY(sr.x, sr.y);
        let mid2 = new XY(er.x, er.y);
        let bothhoriz = (startdir == 'left' || startdir == 'right') && (enddir == 'left' || enddir == 'right');
        let samedir = startdir == enddir;
        if(bothhoriz) {
            if(samedir) {
                let midx = startdir == 'left' ? Math.min(sr.x, er.x) : Math.max(sr.x, er.x);
                mid1 = new XY(midx, sr.y);
                mid2 = new XY(midx, er.y);
            } else if((startdir == 'right' && sr.x > er.x) || (startdir == 'left' && sr.x < er.x)) {
                let midy = Math.round((sr.y + er.y) / 2);
                mid1 = new XY(sr.x, midy);
                mid2 = new XY(er.x, midy);
            } else {
                let midx = Math.round((sr.x + er.x) / 2);
                mid1 = new XY(midx, sr.y);
                mid2 = new XY(midx, er.y);
            }
        } else {
            let midy = Math.round((sr.y + er.y) / 2);
            mid1 = new XY(sr.x, midy);
            mid2 = new XY(er.x, midy);
        }
        graphctx.fillStyle = "#ab0505";
        graphctx.strokeStyle = "#ab0505";
        graphctx.beginPath();
        graphctx.arc(startx, starty, 4, 0, 6.28);
        graphctx.fill();
        graphctx.arc(endx, endy, 4, 0, 6.28);
        graphctx.fill();
        graphctx.beginPath();
        graphctx.moveTo(startx, starty);
        graphctx.lineTo(sr.x, sr.y);
        graphctx.lineTo(mid1.x, mid1.y);
        graphctx.lineTo(mid2.x, mid2.y);
        graphctx.lineTo(er.x, er.y);
        graphctx.lineTo(endx, endy);
        graphctx.stroke();
    }
}
