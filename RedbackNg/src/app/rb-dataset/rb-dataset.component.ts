import { Component, Input } from '@angular/core';
import { RbObject } from '../datamodel';
import { DataService } from '../services/data.service';
import { FilterService } from 'app/services/filter.service';
import { Observable, Subscription } from 'rxjs';
import { ApiService } from 'app/services/api.service';
import { Observer } from 'rxjs';
import { ValueComparator } from 'app/helpers';
import { RbSetComponent } from 'app/abstract/rb-set';
//import { RbSearchTarget } from 'app/rb-search/rb-search-target';
import { UserprefService } from 'app/services/userpref.service';
import { LogService } from 'app/services/log.service';
import { UUID } from 'angular2-uuid';


@Component({
  selector: 'rb-dataset',
  templateUrl: './rb-dataset.component.html',
  styleUrls: ['./rb-dataset.component.css']
})
export class RbDatasetComponent extends RbSetComponent /*implements RbSearchTarget*/  {
  @Input('basesort') baseSort: any;
  @Input('name') name: string; //To be deprecated
  @Input('fetchall') fetchAll: boolean = false;
  @Input('alwaysreceiveupdates') allwaysReceiveUpdates: boolean = false;
  @Input('autoselect') autoSelect: string = "whensingle";
  @Input('addrelated') addrelated: boolean = true;
  @Input('addtoend') addtoend: boolean = false;
  @Input('muteevents') muteevents: string[] = [];
  @Input('eventscript') _eventscript: string;


  public uid: string;
  private dataSubscription: Subscription;
  private connectionSubscription: Subscription;
  private fetchSubscription: Subscription | null = null;
  private receivedWhileLoading: RbObject[] = [];
  private loadFailed: boolean = false;
  private _list: RbObject[] = [];
  private _selectedObjects: RbObject[] = [];
  private _highlightedObjects: RbObject[] | null = null; //null when no highlight
  public totalCount: number = -1;
  public userSearch: string;
  public userFilter: any = null;
  public userSort: any = null;
  public userSelect: any = null;
  public userHighlight: any = null;
  public defaultUserFilter: any = null;
  public defaultUserSort: any = null;
  public mergedFilter: any;
  public resolvedFilter: any;
  public resolvedSort: any;
  public resolvedSearch: string;
  public resolvedHighlight: any;
  public filterSentence: string = null;
  public nextPage: number;
  public pageSize: number;
  public hasMorePages: boolean = true;
  public _loading: boolean = false;
  private observers: Observer<any>[] = [];
  public refreshOnActivate: boolean = true;
  private eventScript: Function;
  private memorySorter: (a: RbObject, b: RbObject) => number = null;


  constructor(
    private dataService: DataService,
    private apiService: ApiService,
    private filterService: FilterService,
    private logService: LogService,
    private userprefService: UserprefService
  ) {
    super();
    this.uid = UUID.UUID();

  }

  setInit() {
    this.dataSubscription = this.dataService.getObjectUpdateObservable().subscribe(object => this.receiveUpdatedObject(object));
    this.connectionSubscription = this.dataService.connected.subscribe(() => this.catchUp());
    this.pageSize = this.fetchAll == true ? 250 : 50;
    this._loading = false;
    this.hasMorePages = true;
    if(this.datasetgroup != null) {
      this.datasetgroup.register((this.id || this.name || this.objectname), this);
    }
    let pref = this.userprefService.getCurrentViewUISwitch('dataset', this.getId());
    if(pref?.saved != null) {
      let def = pref.saved.find(s => s.default == true);
      if(def != null) {
        this.defaultUserFilter = this.filterService.removePrefixDollarSign(def.filter);
        this.defaultUserSort = def.sort;
        if(this.userFilter == null) this.userFilter = this.defaultUserFilter;
        if(this.userSort == null) this.userSort = this.defaultUserSort;
      }
    }
    if(this._eventscript != null) {
      this.eventScript = Function("event", this._eventscript);
    }
    this.publishEvent('init');
  }

  setDestroy() {
    this.clear();
    this.dataSubscription.unsubscribe();
    this.connectionSubscription.unsubscribe();
  }

  onDatasetEvent(event: any) {
    if(event.datasetgroup == null) { //When a dataset is part of a datasetgroup, it will receive events from other datasets. Need to filter them out.
      if (event.event == 'select') {
        if (event.object == null && this.master != null) {
          this.clear();
        } else {
          this.refreshData();
        }
      } else if(event.event == 'load') {
        this.refreshData();
      } else if(event.event == 'clear') {
        this.clear();
      } else if(event.event == 'update') {
        if(this.canLoadData) this.publishEvent('update'); //Child data may need to be redrawn when parent is updated. Only do it if dataset is ready
        this.refreshData();
      } else if(event.event == 'globalvariable') {
        this.refreshData();
      }
    }
  }

  onActivationEvent(state: any) {
    if(state == true && this.refreshOnActivate) {
      this.refreshData();
    }
  }

  public get list() : RbObject[] {
    return this._list;
  }

  public get relatedObject() : RbObject {
    return this.dataset != null ? this.dataset.selectedObject : null;
  }

  public get selectedObject(): RbObject {
    return this._selectedObjects.length == 1 ? this._selectedObjects[0] : null;
  }

  public get selectedObjects() : RbObject[] {
    return this._selectedObjects;
  }

  public set selectedObject(obj: RbObject) {
    this.select(obj);
  }

  public get isLoading() : boolean {
    return this._loading;
  }

  public get hasUserFilter(): boolean {
    return this.userFilter != null && Object.keys(this.userFilter).length > 0;
  }

  public get canLoadData() : boolean {
    return this.initiated
      && this.active
      && (this.master == null || (this.master != null && this.relatedObject != null))
      && (this.requiresuserfilter == false || this.hasUserFilter)
  }

  public contains(obj: RbObject): boolean {
    return this._list.indexOf(obj) > -1;
  }

  public isObjectSelected(object: RbObject) : boolean {
    return this._selectedObjects.indexOf(object) != -1;
  }

  public isObjectHighlighted(object: RbObject) : boolean {
    return this._highlightedObjects == null || this._highlightedObjects.indexOf(object) != -1;
  }

  getObservable() : Observable<any>  {
    return new Observable<any>((observer) => {
      this.observers.push(observer);
    });
  }

  public refreshData(force = false) : boolean {
    if(this.canLoadData) {
      //this.logService.debug("Dataset " + this.id + ": RefreshData ()");
      let prevFilter = this.resolvedFilter;
      let prevSearch = this.resolvedSearch;
      let prevSort = this.resolvedSort;
      let prevHighlight = this.resolvedHighlight;
      this.resolveFilterSort();
      let filterChanged = ValueComparator.notEqual(prevFilter, this.resolvedFilter);
      let searchChanged = ValueComparator.notEqual(prevSearch, this.resolvedSearch);
      let sortChanged = ValueComparator.notEqual(prevSort, this.resolvedSort);
      let highlightChanged = ValueComparator.notEqual(prevHighlight, this.resolvedHighlight);
      if(filterChanged || searchChanged || sortChanged || force) {
        this.clear(false);
        this.fetchNextPage();
        this.fetchHighlight();
        this.refreshOnActivate = false;
        return true;
      } else if(highlightChanged) {
        this.fetchHighlight();
        return true;
      } else {
        return false;
      }
    } else if(this.active == false || this.initiated == false) {
      this.refreshOnActivate = true;
      return false;
    } else {
      return false;
    }
  }

  private resolveFilterSort() {
    let filter = {};
    if(this.userFilter != null && this.userFilter["uid"] != null) {
      filter = this.userFilter;
    } else {
      if(this.baseFilter != null) {
        filter = this.baseFilter;
      }
      if(this.master != null && this.relatedObject != null) {
        filter = this.filterService.mergeFilters(filter, this.master.relationship);
      }
      if(this.userFilter != null) {
        filter = this.filterService.mergeFilters(filter, this.userFilter);
      }
    }
    this.mergedFilter = filter;
    this.resolvedFilter = this.filterService.resolveFilter(filter, this.relatedObject, this.dataset, this.relatedObject);
    this.dataService.subscribeToCreation(this.uid, this.objectname, this.resolvedFilter);
    this.resolvedSort = this.userSort != null ? this.userSort : this.baseSort;
    this.resolvedSearch = this.userSearch;
    this.resolvedHighlight = this.userHighlight;
  }

  public clear(resetResolved = true) {
    this.fetchSubscription?.unsubscribe();
    this._loading = false;
    this.nextPage = 0;
    this.hasMorePages = true;
    this.totalCount = -1;
    for(let obj of this._list) {
      obj.removeSet(this);
    }
    this._list = [];
    this._selectedObjects = [];
    this.receivedWhileLoading = [];
    this.loadFailed = false;
    if(resetResolved) {
      this.resolvedFilter = null;
      this.resolvedSort = null;
      this.resolvedSearch = null;
      this.resolvedHighlight = null;
      this._highlightedObjects = null;
    }
    this.publishEvent('clear');
  }

  public fetchNextPage() {
    this.logService.debug("Dataset " + this.id + ": FetchNextPage (hasMorePages=" + this.hasMorePages + ", fetchAll=" + this.fetchAll + ", resolvedFilter=" + JSON.stringify(this.resolvedFilter) + ")");
    if(this.hasMorePages) {
      const sort = this.userSort != null ? this.userSort : this.baseSort;
      const search = this.userSearch != null ? this.userSearch : null;
      const addRel = this.fetchAll ? false : this.addrelated;
      let observable = null;
      if(this.fetchAll) {
        observable = this.dataService.fetchEntireList(this.objectname, this.resolvedFilter, search, sort);
      } else {
        observable = this.dataService.fetchList(this.objectname, this.resolvedFilter, search, sort, this.nextPage, this.pageSize, addRel);
        this.nextPage++;
      }
      this.fetchSubscription = observable.subscribe({
        next: (data) => {
          this.setData(data);
        },
        error: (error) => {
          this.loadComplete(false);
        },
        complete: () => {
          this.loadComplete(true);
        }
      });
      this._loading = true;
    }
  }

  private setData(data: RbObject[]) {
    for(var i = 0; i < data.length; i++) {
      let obj: RbObject = data[i];
      if(!this.contains(obj)) {
        this._list.push(obj);
        obj.addSet(this);
      }
    }
    if(this.memorySorter != null) {
      this._list.sort(this.memorySorter);
    }
    if(this.fetchAll == false && data.length < this.pageSize) {
      this.hasMorePages = false
    }
  }

  private loadComplete(success) {
    this.logService.debug("Dataset " + this.id + ": LoadComplete (success=" + success + ")");
    this._loading = false;
    this.loadFailed = !success;
    if(this.fetchAll) {
      this.hasMorePages = false;
    }
    let loaded = new Set(this._list);
    let missed = this.receivedWhileLoading.filter(object => !loaded.has(object));
    this.receivedWhileLoading = [];
    missed.forEach(object => this.receiveUpdatedObject(object));
    this.publishEvent('load');
    if(this._list.length == 0) {
      this._selectedObjects = [];
    } else if(this._list.length == 1) {
      if(this.autoSelect == "whensingle" || this.autoSelect == "first") {
        this.select(this._list[0]);
      }
    } else if(this._list.length > 1) {
      if(this.userSelect != null) {
        this.selectByFilter(this.userSelect);
        this.userSelect = null;
      } else if(this._selectedObjects.length > 0) {
        this._selectedObjects = this._selectedObjects.filter(o => this._list.includes(o));
      }
      if(this._selectedObjects.length == 0 && this.autoSelect == "first") {
        this.select(this._list[0]);
      }
    }
    if(this.nextPage == 1) {
      if(this.fetchAll == false && this._list.length > 10) {
        this.apiService.countObjects(this.objectname, this.resolvedFilter, this.userSearch).subscribe(data => {
          this.totalCount = data.result
        });
      } else {
        this.totalCount = this._list.length;
      }
    }
  }

  //Once connected (again), gets what was created while there was no connection to hear about it
  private catchUp() {
    if(this.resolvedFilter != null) {
      if(this.loadFailed) {
        this.clear();
        this.refreshData();
      } else if(this.isLoading == false && this.fetchAll) {
        this.dataService.fetchEntireList(this.objectname, this.resolvedFilter, this.resolvedSearch, this.resolvedSort).subscribe({error: () => {}});
      } else if(this.isLoading == false) {
        this.dataService.fetchList(this.objectname, this.resolvedFilter, this.resolvedSearch, this.resolvedSort, 0, this.pageSize, false).subscribe({error: () => {}});
      }
    }
  }

  private receiveUpdatedObject(object: RbObject) {
    if(this.isLoading) {
      if(object.objectname == this.objectname) this.receivedWhileLoading.push(object);
    } else if(object.objectname == this.objectname && object.deleted == false && this.resolvedFilter != null && this._list.includes(object) == false && (this.userSearch == null || this.userSearch == '') && (this.fetchAll == true || this._list.length < this.pageSize || this.allwaysReceiveUpdates)) {
      if(this.filterService.applies(this.resolvedFilter, object)) {
        this.add(object, true);
        if(this._list.length == 1 && this.autoSelect == 'whensingle') {
          this._selectedObjects = [this._list[0]];
        }
      }
    }
  }

  public objectUpdated(object: RbObject) {
    let filterApplies = this.filterService.applies(this.resolvedFilter, object);
    if(object.deleted || !filterApplies) {
      this.remove(object);
    } else {
      this.publishEvent('update', object);
    }
  }

  public select(object: RbObject, source?: any) {
    this._selectedObjects = [object];
    this.publishEvent('select', object, source);
  }

  public addOneToSelection(object: RbObject, source?: any) {
    if(this._selectedObjects.length == 0) {
      this.select(object, source);
    } else {
      this._selectedObjects.push(object);
      this.publishEvent('select', object, source);
    }
  }

  public addRangeToSelection(object: RbObject, source?: any) {
    if(this._selectedObjects.length == 0) {
      this.select(object);
    } else {
      let i1 = this._list.indexOf(this._selectedObjects[0]);
      let i2 = this._list.indexOf(object);
      let start = Math.min(i1, i2);
      let end = Math.max(i1, i2);
      this._selectedObjects = this._list.slice(start, end + 1);
      this.publishEvent('select', object, source);
    }
  }

  public selectByFilter(filter: any, source?: any) {
    this._selectedObjects = [];
    for(var object of this._list) {
      if(this.filterService.applies(filter, object)) {
        this._selectedObjects.push(object);
      }
      this.publishEvent('select', this._selectedObjects[0], source);
    }
  }

  public selectMany(objects: RbObject[], source?: any) {
    this._selectedObjects = [];
    for(var object of objects) {
      if(this.contains(object)) {
        this._selectedObjects.push(object);
      }
      this.publishEvent('select', this._selectedObjects[0], source);
    }
  }

  public clearSelection(source?: any) {
    if (this._selectedObjects.length > 0) {
      this._selectedObjects = [];
      this.publishEvent('select', null, source);
    }
  }

  public filterSort(event: any) : boolean {
    let fetched = false;
    let newFilter = event.filter;// ?? this.defaultUserFilter;
    let newSort = event.sort;// ?? this.defaultUserSort;
    let newSearch = event.search;
    let filterChange = 'filter' in event && ValueComparator.notEqual(newFilter, this.userFilter);
    let sortChange = 'sort' in event && ValueComparator.notEqual(newSort, this.userSort);
    let searchChange = 'search' in event && newSearch != this.userSearch;
    let highlightChange = 'highlight' in event && ValueComparator.notEqual(event.highlight, this.userHighlight);
    let change = filterChange || sortChange || searchChange || highlightChange || event.select != null;
    if(change) {
      if(filterChange) this.userFilter = newFilter;
      if(sortChange) this.userSort = newSort;
      if(searchChange) this.userSearch = newSearch;
      if(highlightChange) this.userHighlight = event.highlight;
      if(event.select != null) this.userSelect = event.select;
      if(filterChange) this.filterSentence = event.sentence;
      fetched = this.refreshData();
    }
    return fetched;
  }

  //Asks the server which objects of this dataset match the highlight, the list itself is not changed
  private fetchHighlight() {
    let hl = this.resolvedHighlight;
    if(hl == null || ((hl.search == null || hl.search == '') && hl.filter == null)) {
      this._highlightedObjects = null;
      return;
    }
    let filter = hl.filter != null ? {"$and": [this.resolvedFilter, this.filterService.resolveFilter(hl.filter, this.relatedObject, this, this.relatedObject)]} : this.resolvedFilter;
    let search = hl.search != null && hl.search != '' ? hl.search : null;
    let found: RbObject[] = [];
    this.dataService.fetchEntireList(this.objectname, filter, search, null).subscribe({
      next: (data) => found.push(...data),
      complete: () => {
        if(this.resolvedHighlight == hl) this._highlightedObjects = found;
      }
    });
  }

  public create() {
    this.dataService.create(this.objectname, null, this.resolvedFilter).subscribe(newObject => this.addObjectAndSelect(newObject));
  }

  public delete(obj: RbObject) {
    this.dataService.delete(obj).subscribe(result => this.remove(obj));
  }

  public addObjectAndSelect(obj: RbObject) {
    this.add(obj);
    this.select(obj);
  }

  /**
   * Puts an object in the list.
   * - inSortOrder: place it by the dataset's sort (an object the server pushed), else at the top or end (one the user just made)
   */
  public add(obj: RbObject, inSortOrder: boolean = false) {
    let index = this._list.indexOf(obj);
    if(index > -1) {
      this._list.splice(index, 1);
    }
    if(inSortOrder && this.resolvedSort != null) {
      let next = this._list.findIndex(o => this.sortCompare(obj, o) < 0);
      this._list.splice(next > -1 ? next : this._list.length, 0, obj);
    } else if(this.addtoend == true) {
      this._list.push(obj);
    } else {
      this._list.unshift(obj);
    }
    if(this.memorySorter != null) {
      this._list.sort(this.memorySorter);
    }
    obj.addSet(this);
    this.publishEvent("load", obj);
  }

  private sortCompare(a: RbObject, b: RbObject): number {
    for(let key of Object.keys(this.resolvedSort).sort()) {
      let sort = this.resolvedSort[key];
      let ret = ValueComparator.sort(a.get(sort.attribute), b.get(sort.attribute)) * (sort.dir ?? 1);
      if(ret != 0) return ret;
    }
    return 0;
  }

  /**
   * Reorders the objects already loaded, without fetching again.
   * - compare: the usual Array.sort function, (a, b) => number
   * - publishes a 'sort' event so the views on this dataset redraw
   */
  public setMemorySorter(compare: (a: RbObject, b: RbObject) => number) {
    this.memorySorter = compare;
    this._list.sort(compare);
    this.publishEvent("sort");
  }

  public removeSelected() {
    this.remove(this.selectedObject);
    this.selectedObject = null;
  }

  public remove(obj: RbObject) {
    let index = this._list.indexOf(obj);
    if(index > -1) {
      this._list.splice(index, 1);
      obj.removeSet(this);
      this.publishEvent("removed", obj);
    }
  }

  private publishEvent(event: string, object?: RbObject, source?: any) {
    if (this.muteevents.indexOf(event) == -1) {
      let evt = {
        event: event,
        dataset: this,
        object: object,
        source: source
      }
      this.observers.forEach((observer) => {
        observer.next(evt);
      });
      if(this.datasetgroup != null) {
        this.datasetgroup.groupMemberEvent(evt);
      }
      if(this.eventScript != null) {
        try {
          this.eventScript.call(window.redback, evt);
        } catch(err) {
          this.logService.error(err);
        }
      }
    }
  }

  //Getters used mainly for SearchTarget
  public getId(): string {
    return this.id || this.name || this.objectname; //name and objectname are for backwards compatibility
  }

  public getObjectName(): string {
    return this.objectname;
  }

  /*public getSearchTargetType(): string {
    return "dataset";
  }

  public getBaseFilter(): any {
    return this.baseFilter;
  }

  public getMasterFilter() : any {
    return this.master?.relationship;
  }
  
  public getUserFilter() {
    return this.userFilter;
  }

  public getUserSort() {
    return this.userSort;
  }*/
}
