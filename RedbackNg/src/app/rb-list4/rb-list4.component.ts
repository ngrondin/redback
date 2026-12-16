import { Component, ViewContainerRef, ViewChild, Input } from '@angular/core';
import { RbDataObserverComponent } from 'app/abstract/rb-dataobserver';
import { NavigateEvent, RbObject, RELATED_LOADING } from 'app/datamodel';
import { ColorConfig, Evaluator, Formatter, RecalcPlanner, VAEConfig } from 'app/helpers';
import { ApiService } from 'app/services/api.service';
import { ModalService } from 'app/services/modal.service';
import { NavigateService } from 'app/services/navigate.service';
import { UserprefService } from 'app/services/userpref.service';
import { RbScrollComponent } from 'app/rb-scroll/rb-scroll.component';


const IsoDateRegExp: RegExp = /\d{4}-[01]\d-[0-3]\dT[0-2]\d:[0-5]\d:[0-5]\d(\.\d+|)([+-][0-2]\d:[0-5]\d|Z)/;

export class ListFieldConfig {
  text: VAEConfig;
  color: ColorConfig;
  format: string

  constructor(attribute: string, expression: string, colorexpression: string, format: string) {
    this.text = new VAEConfig({attribute: attribute, expression: expression});
    this.color = new ColorConfig({expression: colorexpression});
    this.format = format;
  }

  get hasText(): boolean {
    return this.text.attribute != null || this.text.function != null;
  }

  getValue(object: RbObject): any {
    let raw = this.text.getValue(object);
    if(raw == RELATED_LOADING) {
      return {value: null, type: 'loading'};
    } else if(raw === true || raw === false) {
      return {value: raw, type: 'bool'};
    } else if(raw !== null && raw !== "" && !isNaN(raw)) {
      return {value: raw, type: 'badge'};
    } else if(raw != null) {
      const text = this.format != null ? Formatter.format(raw, this.format) : this.autoFormatText(raw);
      const color = this.color.getColor(object);
      return {value: text, type: 'text', color: color};
    }
  }

  private autoFormatText(txt: any) : string {
    if(txt === null || txt === undefined) {
      return "";
    } else if(IsoDateRegExp.test(txt)) {
      return Formatter.formatDateTime(new Date(txt));
    } else {
      return txt.toString();
    }
  }
}

@Component({
  selector: 'rb-list4',
  templateUrl: './rb-list4.component.html',
  styleUrls: ['./rb-list4.component.css']
})
export class RbList4Component extends RbDataObserverComponent {
  @Input('mainattribute') mainattribute?: string;
  @Input('mainexpression') mainexpression?: string;
  @Input('mainformat') mainformat?: string;
  @Input('maincolor') maincolor?: string;
  @Input('subattribute') subattribute?: string;
  @Input('subexpression') subexpression?: string;
  @Input('subformat') subformat?: string;
  @Input('subcolor') subcolor?: string;
  @Input('meta1attribute') meta1attribute?: string;
  @Input('meta1expression') meta1expression?: string;
  @Input('meta1format') meta1format?: string;
  @Input('meta1color') meta1color?: string;
  @Input('meta2attribute') meta2attribute?: string;
  @Input('meta2expression') meta2expression?: string;
  @Input('meta2format') meta2format?: string;
  @Input('meta2color') meta2color?: string;
  @Input('imageattribute') imageattribute?: string;
  @Input('color') color?: string;
  @Input('colormap') colormap: any;
  @Input('colorattribute') colorattribute?: string;
  @Input('modal') modal?: string;
  @Input('navigate') link?: string;
  @Input('clickscript') clickscript?: string;
  @Input('allowdrag') allowdrag: boolean = false;
  @Input('enhancedrag') enhanceDragScript: string = "";
  @Input('showrefresh') showrefresh: boolean = true;
  @Input('emptytext') emptytext: string = "No records";
  @Input('selectedbordercolor') selectedBorderColor: string | null = null;
  @Input('sortfunction') sortFunction: string | null = null;
  @ViewChild('mainscroll') mainscroll?: RbScrollComponent;

  enhancedList: any[] = []
  isoDateRegExp: RegExp = /\d{4}-[01]\d-[0-3]\dT[0-2]\d:[0-5]\d:[0-5]\d(\.\d+|)([+-][0-2]\d:[0-5]\d|Z)/;
  reachedBottom: boolean = false;
  enhanceDragDataCallback?: Function;
  click?: Function;

  main!: ListFieldConfig;
  sub!: ListFieldConfig;
  meta1!: ListFieldConfig;
  meta2!: ListFieldConfig;
  backColor!: ColorConfig;

  recalcPlanner!: RecalcPlanner;

  constructor(
    public userprefService: UserprefService,
    public apiService: ApiService,
    public modalService: ModalService,
    public navigateService: NavigateService
  ) {
    super();
  }

  dataObserverInit() {
    this.recalcPlanner = new RecalcPlanner(this.calcList.bind(this));
    this.enhanceDragDataCallback = this.enhanceDragScript != null && this.enhanceDragScript != "" ? Function("object", "return (" + this.enhanceDragScript + ")") : this.enhanceDragData.bind(this);
    this.main = new ListFieldConfig(this.getUserParam("mainattribute"), this.getUserParam("mainexpression"), this.getUserParam("maincolor"), this.getUserParam("mainformat"));
    this.sub = new ListFieldConfig(this.getUserParam("subattribute"), this.getUserParam("subexpression"), this.getUserParam("subcolor"), this.getUserParam("subformat"));
    this.meta1 = new ListFieldConfig(this.getUserParam("meta1attribute"), this.getUserParam("meta1expression"), this.getUserParam("meta1color"), this.getUserParam("meta1format"));
    this.meta2 = new ListFieldConfig(this.getUserParam("meta2attribute"), this.getUserParam("meta2expression"), this.getUserParam("meta2color"), this.getUserParam("meta2format"));
    this.backColor = new ColorConfig({expression: this.getUserParam("color"), attribute: this.getUserParam("colorattribute"), map: this.getUserParam("colormap")});
    this.click = this.clickscript != null ? Function("event", this.clickscript) : undefined;
  }

  dataObserverDestroy() {
  }

  onDatasetEvent(event: any) {
    if(this.active && event.datasetgroup == null) {
      if(event.event == 'load' || event.event == 'removed' || event.event == 'clear' || event.event == 'update') {
        this.redraw();
      } else if(event.event == 'select' && event.source != this) {
        this.scrollToObject(event.object);
      }
    }
  }

  onActivationEvent(state: boolean) {
    if(this.active) {
      this.redraw();
    }
  }

  get userPref() : any {
    return this.id != null ? this.userprefService.getCurrentViewUISwitch("list4", this.id) : null;
  }

  getUserPref(attr: string) {
    return this.userPref != null ? this.userPref[attr] : null;
  }

  isSelected(object: RbObject) : boolean {
    return this.targetDataset?.isObjectSelected(object) || false;
  }

  public redraw() {
    this.recalcPlanner.request();
  }

  public calcList() {
    this.enhancedList = [];
    let sourcelist = this.list;
    if(this.sortFunction != null) {
      let sortIndexes = this.list.map(o => ({obj: o, order: this.loadedView.callFunction(this.sortFunction, o)}));
      sortIndexes.sort((a, b) => a.order - b.order);
      sourcelist = sortIndexes.map(i => i.obj);
    }
    for(let obj of sourcelist) {
      let data: any = {
        object: obj,
        main: this.main.getValue(obj),
        sub: this.sub.getValue(obj),
        meta1: this.meta1.getValue(obj),
        meta2: this.meta2.getValue(obj),
        color: this.backColor.getColor(obj) || 'transparent',
        allowdrag: this.allowdrag
      }

      if(this.imageattribute != null) {
        let fileVal = obj.get(this.imageattribute);
        if(fileVal != null) {
          data.image = 'url(\'' + fileVal.thumbnail + '\')';
        } else {
          data.image = '';
        }
      }

      if(data.main == null || (data.main != null && data.main.type != 'loading' && (data.main.value == null || data.main.value == ""))) {
        if(data.sub != null && data.sub.value != null && data.sub.value != "") {
          data.main = data.sub;
          data.sub = null;
        } else {
          data.main = {value: "No Label"}
        }
      }
      this.enhancedList.push(data);
    }
  }

  private getUserParam(param: string) : any {
    let thisAsAny: any = this;
      let val = thisAsAny[param];
      if(this.userPref != null && this.userPref[param] != null) {
        val = this.userPref[param];
      }
      return val;
  }

  showCount() : boolean {
    return this.showrefresh && this.targetDataset != null && this.targetDataset.totalCount > 10;
  }

  getCountText() : string | null {
    return this.targetDataset != null ? this.targetDataset.totalCount.toString() : null;
  }

  showRefresh() : boolean {
    return this.showrefresh;
  }

  itemClicked(object: RbObject, event: any) {
    if(event.ctrlKey == true || event.metaKey == true) {
      this.targetDataset?.addOneToSelection(object, this);
    } else if(event.shiftKey == true) {
      this.targetDataset?.addRangeToSelection(object, this);
    } else {
      let alreadySelected = this.targetDataset?.isObjectSelected(object);
      if(!alreadySelected) this.targetDataset?.select(object, this);
      if(this.click != null) {
        let event = {alreadyselected: alreadySelected, object: object, dataset: this.targetDataset};
        this.click(event);
      }
      if(this.modal != null) {
        this.modalService.open(this.modal);
      } else if(this.link != null && this.rbObject != null) {
        this.navigateService.navigateTo({
          objectname: this.rbObject.objectname,
          datatargets:[{
            filter: {uid: "'" + this.rbObject.uid + "'"}
          }]
        });
      }
    }
  }

  public enhanceDragData(object: RbObject) : any {
    if(object != null && this.targetDataset != null) {
      return [object].concat(this.targetDataset.selectedObjects.filter(o => o.uid != object.uid));
    } else {
      return null
    }
  }

  refresh() {
    this.targetDataset?.refreshData(true);
  }

  scrollToObject(object: RbObject) {
    let item = this.enhancedList.find(i => i.object == object);
    if(item != null) {
      let index = this.enhancedList.indexOf(item);
      let height = this.mainscroll?.getContentHeight();
      let top = index * (height / this.enhancedList.length);
      this.mainscroll?.scrollToVPos(top, true);
    }
  }

  onScroll(event: any) {
    if(event.currentTarget.scrollTop > (event.currentTarget.scrollHeight - (1.5*event.currentTarget.clientHeight)) && this.reachedBottom == false) {
      this.reachedBottom = true;
      this.targetDataset?.fetchNextPage();
      setTimeout(() => {this.reachedBottom = false}, 1000);
    }
  }

}
