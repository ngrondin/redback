import { FilterAttributeConfig, SortAttributeConfig } from "./rb-filter-builder-configs";

const dateCriteriaStartMinus = "(new Date((new Date()).getTime() - ";
const dateCriteriaStartPlus = "(new Date((new Date()).getTime() + ";
const dateCriteriaEnd = ")).toISOString()";

export class FilterGroupConstruct {
  public items: FilterItemConstruct[] = [];
  public residual: any = {};
}

export class FilterItemConstruct {
    public config: FilterAttributeConfig;
    public val1: any;
    public val2: string;
    public val3: string;
    public options: any[] = [];

    constructor(c: FilterAttributeConfig, v: any) {
      this.config = c;
      if(this.config.type == 'string') {
        if(v != null) {
          if(v == 'null') {
            this.val1 = null;
          } else if(v.startsWith("'*") && v.endsWith("*'")) {
            this.val1 = v.substring(2, v.length - 2);
          } else {
            this.val1 = v;
          }
        }
      } else if(this.config.type == 'date') {
        if(v != null && typeof v == 'object') {
          let gt = 0, lt = 0;
          if(v.hasOwnProperty('$gt')) {
            if(this.isRelativeDate(v['$gt'])) {
              this.val2 = this.getValueOfRelativeDate(v['$gt']);
              gt = 2;
            } else {
              this.val2 = v['$gt'].substring(1, v['$gt'].length - 1);
              gt = 1;
            }
          }
          if(v.hasOwnProperty('$lt')) {
            if(this.isRelativeDate(v['$lt'])) {
              this.val3 = this.getValueOfRelativeDate(v['$lt']);
              lt = 2;
            } else {
              this.val3 = v['$lt'].substring(1, v['$lt'].length - 1);
              lt = 1;
            }
          }
          if(gt > 0 && lt > 0) {
            if(gt == 2 && lt == 2) {
              this.val1 = 'rollwindow';
            } else if(gt == 1 && lt == 1) {
              this.val1 = 'between';
            }
          } else if(gt == 2) {
            if(this.val2 == "3600000") {
              this.val1 = 'lasthour';
            } else if(this.val2 == "86400000") {
              this.val1 = 'lastday';
            } else {
              this.val1 = 'sincelast';
            }
          } else if(gt == 1) {
            this.val1 = 'since';
          } else if(lt == 2) {
            if(this.val2 == "3600000") {
              this.val1 = 'nexthour';
            } else if(this.val2 == "86400000") {
              this.val1 = 'nextday';
            } else {
              this.val1 = 'untilnext';
            }
          } else if(lt == 1) {
            this.val1 = 'until';
          }
        }
      } else if(this.config.type == 'multiselect' || this.config.type == 'relatedmultiselect') {
        if(v != null && typeof v == 'object' && v.hasOwnProperty("$in")) {
          this.val1 = v["$in"].map(item => item == "null" ? null : item.substring(1, item.length - 1));
        } else {
          this.val1 = [];
        }
      } else if(this.config.type == 'switch') {
        this.val1 = v == true ? true : false;
      }
    }

    public get isEmptySelection() : boolean {
      return (this.config.type == 'multiselect' || this.config.type == 'relatedmultiselect') && this.val1.length == 0;
    }

    public getFilterValue() : any {
      if(this.config.type == 'string') {
        if(this.val1 == null) {
          return "null";
        } else {
          return "'*" + this.val1 + "*'";
        }
      } else if(this.config.type == 'date') {
        if(this.val1 == 'lasthour') {
          return {"$gt": dateCriteriaStartMinus + 3600000 + dateCriteriaEnd};
        } else if(this.val1 == 'lastday') {
          return {"$gt": dateCriteriaStartMinus + 86400000 + dateCriteriaEnd};
        } else if(this.val1 == 'sincelast') {
          return {"$gt": dateCriteriaStartMinus + this.val2 + dateCriteriaEnd};
        } else if(this.val1 == 'since') {
          return {"$gt":"'" + this.val2 + "'"};
        } else if(this.val1 == 'nexthour') {
          return {"$lt": dateCriteriaStartPlus + 3600000 + dateCriteriaEnd};
        } else if(this.val1 == 'nextday') {
          return {"$lt": dateCriteriaStartPlus + 86400000 + dateCriteriaEnd};
        } else if(this.val1 == 'untilnext') {
          return {"$lt": dateCriteriaStartPlus + this.val3 + dateCriteriaEnd};
        } else if(this.val1 == 'until') {
          return {"$lt":"'" + this.val3 + "'"};
        } else if(this.val1 == 'between') {
          return {"$gt":"'" + this.val2 + "'", "$lt":"'" + this.val3 + "'"};
        } else if(this.val1 == 'rollwindow') {
          return {"$gt": dateCriteriaStartMinus + this.val2 + dateCriteriaEnd, "$lt": dateCriteriaStartPlus + this.val3 + dateCriteriaEnd};
        }
      } else if(this.config.type == 'multiselect' || this.config.type == 'relatedmultiselect') {
        return {"$in": this.val1.map(item => item != null ? "'" + item + "'" : "null")};
      } else if(this.config.type == 'switch') {
        return this.val1 == true ? true : false;
      }
    }

    public getSentence() : string {
      let valPart = null;
      if(this.config.type == 'string') {
        if(this.val1 != null) {
          valPart = "contains '" + this.val1 + "'";
        } 
      } else if(this.config.type == 'date') {
        if(this.val1 == 'lasthour') {
          valPart = "is in the last hour";
        } else if(this.val1 == 'lastday') {
          valPart = "is in the last day";
        } else if(this.val1 == 'sincelast') {
          valPart = "is in the last " + Math.round(parseInt(this.val2) / 60000) + " minutes";
        } else if(this.val1 == 'since') {
          valPart = "is since " + this.val2;
        } else if(this.val1 == 'nexthour') {
          valPart = "is in the next hour";
        } else if(this.val1 == 'nextday') {
          valPart = "is in the next day";
        } else if(this.val1 == 'untilnext') {
          valPart = "is until the next " + Math.round(parseInt(this.val2) / 60000) + " minutes";
        } else if(this.val1 == 'until') {
          valPart = "is until " + this.val2;
        } else if(this.val1 == 'between') {
          valPart = "is between " + this.val2 + " and  " + this.val3;
        } else if(this.val1 == 'rollwindow') {
          valPart = "is between the last " + Math.round(parseInt(this.val2) / 60000) + " minutes and the last " +  Math.round(parseInt(this.val2) / 60000) + " minutes";
        }
      } else if(this.config.type == 'multiselect' || this.config.type == 'relatedmultiselect') {
        var list = this.val1.map(val => this.options.find(o => o.value == val)).filter(val => val != null).map(val => "'" + val.name + "'");
        valPart = list.length == 1 ? "is " + list[0] : list.length > 1 ? "is one of " + list.join(", ") : null;
      } else if(this.config.type == 'switch') {
        valPart = "is " + (this.val1 == true ? "true" : "false");
      }
      return valPart != null  ? this.config.label + " " + valPart : null;
    }

    public get optionsCount() : number {
      return this.options.length;
    }
    
    public get allSelected() : boolean {
      return this.options.length > 0 && this.options.every(o => this.val1.includes(o.value));
    }

    public get totalCount() : number {
      return this.options.reduce((sum, o) => sum + (o.count ?? 0), 0);
    }

    public selectAll(on: boolean) {
      this.val1 = on ? this.options.map(o => o.value) : [];
    }

    private isRelativeDate(str: string): boolean {
      return (str.startsWith(dateCriteriaStartPlus) || str.startsWith(dateCriteriaStartMinus)) && str.endsWith(dateCriteriaEnd);
    }

    private getValueOfRelativeDate(str: string) : string {
      let part = str.substring(dateCriteriaStartMinus.length, str.length - dateCriteriaEnd.length);
      return part.trim();
    }
  }





export class SortItemConstruct {
    public config: SortAttributeConfig;
    public direction: number;
    public order: number;

    constructor(c: SortAttributeConfig, o: number, v: any) {
      this.config = c;
      this.order = o;
      if(v != null) {
        this.direction = v.dir;
      }
    }

    public getSortValue() : any {
      return {attribute: this.config.attribute, dir: this.direction};
    }
  }


  export class SavedEntry {
    public name: string;
    public filter: any;
    public sort: any;
    public default: boolean;
    public persisted: boolean;

    constructor(n: string, f: any, s: any, d: boolean, p: boolean) {
      this.name = n;
      this.filter = f;
      this.sort = s;
      this.default = d;
      this.persisted = p;
    }
  }
