import { Component, HostListener, Inject } from '@angular/core';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { RbDatasetComponent } from 'app/rb-dataset/rb-dataset.component';
import { RbObject } from 'app/datamodel';
import { LoadedView } from 'app/loader';
import { NavigateService } from 'app/services/navigate.service';

export class DebugRelatedEntry {
  constructor(
    public attribute: string,
    public objects: RbObject[]
  ) { }
}

@Component({
  selector: 'rb-debug',
  templateUrl: './rb-debug.component.html',
  styleUrls: ['./rb-debug.component.css']
})
export class RbDebugComponent {
  selectedView: LoadedView | null = null;
  selectedDataset: RbDatasetComponent | null = null;
  selectedObject: RbObject | null = null;

  constructor(
    public navigateService: NavigateService
  ) {
    //let currentName = this.navigateService.getCurrentViewName();
    //this.selectedView = this.views.find(v => v.name == currentName) ?? null;
  }

  @HostListener('click', ['$event']) backgroundClick($event) {
    this.close();
  }

  public get views(): LoadedView[] {
    return this.navigateService.getLoadedViews();
  }

  public get currentViewName(): string {
    return this.navigateService.getCurrentViewName();
  }

  public get datasets(): RbDatasetComponent[] {
    if(this.selectedView == null) return [];
    return this.selectedView.allSets.filter((s): s is RbDatasetComponent => s instanceof RbDatasetComponent);
  }

  public get objects(): RbObject[] {
    return this.selectedDataset?.list ?? [];
  }

  public get relatedEntries(): DebugRelatedEntry[] {
    let ret: DebugRelatedEntry[] = [];
    if(this.selectedObject == null) return ret;
    for(let attribute of Object.keys(this.selectedObject.related)) {
      let objects: RbObject[] = [];
      this.collectRelated(this.selectedObject.related[attribute], objects);
      if(objects.length > 0) {
        ret.push(new DebugRelatedEntry(attribute, objects));
      }
    }
    return ret;
  }

  private collectRelated(value: any, objects: RbObject[]) {
    if(value instanceof RbObject) {
      if(objects.indexOf(value) == -1) objects.push(value);
    } else if(Array.isArray(value)) {
      for(let item of value) {
        this.collectRelated(item, objects);
      }
    } else if(value != null && typeof value == 'object') {
      for(let key of Object.keys(value)) {
        this.collectRelated(value[key], objects);
      }
    }
  }

  public selectView(view: LoadedView) {
    this.selectedView = view;
    this.selectedDataset = null;
    this.selectedObject = null;
  }

  public selectDataset(dataset: RbDatasetComponent) {
    this.selectedDataset = dataset;
    this.selectedObject = null;
  }

  public selectObject(object: RbObject) {
    this.selectedObject = object;
  }

  public datasetLabel(dataset: RbDatasetComponent): string {
    return dataset.getId();
  }

  public json(value: any): string {
    if(value == null) return "null";
    try {
      return JSON.stringify(value, null, 2);
    } catch(err) {
      return String(value);
    }
  }

  public close() {

  }

}
