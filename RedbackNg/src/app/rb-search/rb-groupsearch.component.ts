import { Component, Input, ViewContainerRef, ComponentRef, Injector, ViewChild } from '@angular/core';
import { OverlayRef, Overlay } from '@angular/cdk/overlay';
import { CONTAINER_DATA } from 'app/tokens';
import { PortalInjector, ComponentPortal } from '@angular/cdk/portal';
import { RbFilterBuilderComponent } from 'app/rb-filter-builder/rb-filter-builder.component';
import { RbFieldInputComponent } from 'app/inputs/abstract/rb-field-input';
import { FilterBuilderConfig } from 'app/rb-filter-builder/rb-filter-builder-configs';
import { SearchMode } from './rb-search-model';
import { RbDatasetComponent } from 'app/rb-dataset/rb-dataset.component';
import { RbPopupHardlistComponent } from 'app/popups/rb-popup-hardlist/rb-popup-hardlist.component';
import { RbPopupComponent } from 'app/popups/rb-popup/rb-popup.component';
import { PopupService } from 'app/services/popup.service';

@Component({
  selector: 'rb-groupsearch',
  templateUrl: './rb-search.component.html',
  styleUrls: ['../inputs/abstract/rb-field-input.css', './rb-search.component.css']
})
export class RbGroupSearchComponent extends RbFieldInputComponent {
  public searchTimer: any = null;
  public modes: any = null;
  public mode = {filterconfig:null};
  public showsearchfield = true;

  constructor(
    public injector: Injector,
    public viewContainerRef: ViewContainerRef
  ) {
    super();
    this.label = "Search";
    this.defaultIcon = "search";
    this.defaultSize = 1;
    this.grow = 1;
    this.margin = false;
  }

  inputInit() {
   
  }

  onDatasetEvent(event: any) {
  }

  onActivationEvent(state: boolean) {
  }

  public setDisplayValue(val: any) {
    this.editedValue = val;
    this.searchAfterDelay(this.editedValue);
  }

  public get hasFilter() {
    return false;
  }

  searchAfterDelay(val: string) {
    if(this.searchTimer != null) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.search(val), 500);
  }

  search(val: string) {
    let fetched = false;
    for(var key in this.datasetgroup.datasets) {
      let dsFetched = this.datasetgroup.datasets[key].filterSort({search: val});
      fetched = fetched || dsFetched;
    }
    if(!fetched) {
      this.searchAfterDelay(val);
    }
  }

  finishEditing() {
    this.commit(this.editedValue);
    super.finishEditing();
  }

  openModeSelector() {

  }

  closeModeSelector() {

  }

  selectMode(mode: SearchMode) {

  }

  openFilterBuilder() {

  }

  closeFilterBuilder(event: any) {

  }

  cancelFilterBuilder() {

  }

}
