import { ComponentRef, Component, ViewContainerRef } from "@angular/core";
import { RbActivatorComponent } from "app/abstract/rb-activator";
import { RbSetComponent } from "app/abstract/rb-set";
import { AppInjector } from "app/injector";
import { LogService } from "app/services/log.service";
import { RbDynamicGraphComponent } from "app/graphs/rb-dynamicgraph/rb-dynamicgraph.component";
import { RbNumberTilesComponent } from "app/graphs/rb-number-tiles/rb-number-tiles.component";
import { RbAddressInputComponent } from "app/inputs/rb-address-input/rb-address-input.component";
import { RbChoiceInputComponent } from "app/inputs/rb-choice-input/rb-choice-input.component";
import { RbCodeInputComponent } from "app/inputs/rb-code-input/rb-code-input.component";
import { RbCurrencyInputComponent } from "app/inputs/rb-currency-input/rb-currency-input.component";
import { RbDatetimeInputComponent } from "app/inputs/rb-datetime-input/rb-datetime-input.component";
import { RbDurationInputComponent } from "app/inputs/rb-duration-input/rb-duration-input.component";
import { RbFileInputComponent } from "app/inputs/rb-file-input/rb-file-input.component";
import { RbNumberInputComponent } from "app/inputs/rb-number-input/rb-number-input.component";
import { RbPercentInputComponent } from "app/inputs/rb-percent-input/rb-percent-input.component";
import { RbRelatedInputComponent } from "app/inputs/rb-related-input/rb-related-input.component";
import { RbHierarchyInputComponent } from "app/inputs/rb-hierarchy-input/rb-hierarchy-input.component";
import { RbStarsInputComponent } from "app/inputs/rb-stars-input/rb-stars-input.component";
import { RbStringInputComponent } from "app/inputs/rb-string-input/rb-string-input.component";
import { RbSwitchInputComponent } from "app/inputs/rb-switch-input/rb-switch-input.component";
import { RbTextareaInputComponent } from "app/inputs/rb-textarea-input/rb-textarea-input.component";
import { RbActiongroupComponent } from "app/clickable/rb-actiongroup/rb-actiongroup.component";
import { RbAggregatesetComponent } from "app/rb-aggregateset/rb-aggregateset.component";
import { RbCalendarComponent } from "app/rb-calendar/rb-calendar.component";
import { RbDatasetComponent } from "app/rb-dataset/rb-dataset.component";
import { RbDatasetGroupComponent } from "app/rb-datasetgroup/rb-datasetgroup.component";
import { RbDynamicformComponent } from "app/rb-dynamicform/rb-dynamicform.component";
import { RbFiledropComponent } from "app/rb-filedrop/rb-filedrop.component";
import { RbFilelistComponent } from "app/rb-filelist/rb-filelist.component";
import { RbFilesetComponent } from "app/rb-fileset/rb-fileset.component";
import { RbFormComponent } from "app/rb-form/rb-form.component";
import { RbGanttComponent } from "app/rb-gantt/rb-gantt.component";
import { RbHsectionComponent } from "app/rb-hsection/rb-hsection.component";
import { RbHseparatorComponent } from "app/rb-hseparator/rb-hseparator.component";
import { RbLayoutComponent } from "app/rb-layout/rb-layout.component";
import { RbLinkComponent } from "app/rb-link/rb-link.component";
import { RbListComponent } from "app/rb-list/rb-list.component";
import { RbList4Component } from "app/rb-list4/rb-list4.component";
import { RbCategorylistComponent } from "app/rb-categorylist/rb-categorylist.component";
import { RbTreeComponent } from "app/rb-tree/rb-tree.component";
import { RbLogComponent } from "app/rb-log/rb-log.component";
import { RbMapComponent } from "app/rb-map/rb-map.component";
import { RbModalComponent } from "app/rb-modal/rb-modal.component";
import { RbProcessactionsComponent } from "app/clickable/rb-processactions/rb-processactions.component";
import { RbSearchComponent } from "app/rb-search/rb-search.component";
import { RbGroupSearchComponent } from "app/rb-search/rb-groupsearch.component";
import { RbSpacerComponent } from "app/rb-spacer/rb-spacer.component";
import { RbTabSectionComponent } from "app/rb-tab-section/rb-tab-section.component";
import { RbTabComponent } from "app/rb-tab/rb-tab.component";
import { RbTableComponent } from "app/rb-table/rb-table.component";
import { RbLinktableComponent } from "app/rb-linktable/rb-linktable.component";
import { RbTileComponent } from "app/rb-tile/rb-tile.component";
import { RbTimelineComponent } from "app/rb-timeline/rb-timeline.component";
import { RbVcollapseComponent } from "app/rb-vcollapse/rb-vcollapse.component";
import { RbVsectionComponent } from "app/rb-vsection/rb-vsection.component";
import { RbActionButtonComponent } from "app/clickable/rb-actionbutton/rb-actionbutton.component";
import { RbRichtextInputComponent } from "app/inputs/rb-richtext-input/rb-richtext-input.component";
import { RbVseparatorComponent } from "app/rb-vseparator/rb-vseparator.component";
import { RbDynamicformeditorComponent } from "app/rb-dynamicformeditor/rb-dynamicformeditor.component";
import { RbFunnelComponent } from "app/rb-funnel/rb-funnel.component";
import { RbHeatmapComponent } from "app/rb-heatmap/rb-heatmap.component";
import { RbActionlistComponent } from "app/clickable/rb-actionlist/rb-actionlist.component";
import { RbUrlInputComponent } from "app/inputs/rb-url-input/rb-url-input.component";
import { RbStackedGraphComponent } from "app/graphs/rb-stacked-graph/rb-stacked-graph.component";
import { RbVbarGraphComponent } from "app/graphs/rb-vbar-graph/rb-vbar-graph.component";
import { RbHbarGraphComponent } from "app/graphs/rb-hbar-graph/rb-hbar-graph.component";
import { RbScrollComponent } from "app/rb-scroll/rb-scroll.component";
import { RbGroupComponent } from "app/rb-group/rb-group.component";
import { RbTextComponent } from "app/rb-text/rb-text.component";
import { RbHcollapseComponent } from "app/rb-hcollapse/rb-hcollapse.component";
import { RbProgressComponent } from "app/rb-progress/rb-progress.component";
import { RbImageComponent } from "app/rb-image/rb-image.component";
import { RbTagsInputComponent } from "app/inputs/rb-tags-input/rb-tags.component";
import { RbSelectorComponent } from "app/rb-selector/rb-selector.component";
import { RbMultiRelatedInputComponent } from "app/inputs/rb-multi-related-input/rb-multi-related-input.component";
import { RbColorInputComponent } from "app/inputs/rb-color-input/rb-color-input.component";
import { RbPasswordInputComponent } from "app/inputs/rb-password-input/rb-password-input.component";
import { RbIconComponent } from "app/rb-icon/rb-icon.component";
import { RbRepeaterComponent } from "app/rb-repeater/rb-repeater.component";
import { RbPivotTableComponent } from "app/graphs/rb-pivot-table/rb-pivot-table.component";
import { RbInlineInputComponent } from "app/inputs/rb-inline-input/rb-inline-input.component";
import { RbComponent } from "app/abstract/rb-component";
import { NavigateBackData, NavigateEventCompTarget, NavigateEventDataTarget } from "./datamodel";
import { RbMultilist4Component } from "./rb-multilist4/rb-multilist4.component";

export const componentRegistry: {[key:string]: any} = {
    "dataset": RbDatasetComponent,
    "datasetgroup": RbDatasetGroupComponent,
    "layout": RbLayoutComponent,
    "form": RbFormComponent,
    "hsection": RbHsectionComponent,
    "vsection": RbVsectionComponent,
    "tabsection": RbTabSectionComponent,
    "tab": RbTabComponent,
    "input": RbStringInputComponent,
    "numberinput":RbNumberInputComponent,
    "relatedinput": RbRelatedInputComponent,
    "multirelatedinput": RbMultiRelatedInputComponent,
    "hierarchyinput": RbHierarchyInputComponent,
    "inlineinput": RbInlineInputComponent,
    "list3": RbListComponent,
    "list4": RbList4Component,
    "multilist4": RbMultilist4Component,
    "categorylist": RbCategorylistComponent,
    "tree": RbTreeComponent,
    "button": RbActionButtonComponent,
    "search": RbSearchComponent,
    "groupsearch": RbGroupSearchComponent,
    "actiongroup": RbActiongroupComponent,
    "addressinput": RbAddressInputComponent,
    "aggregateset": RbAggregatesetComponent,
    "choiceinput": RbChoiceInputComponent,
    "codeinput": RbCodeInputComponent,
    "currencyinput": RbCurrencyInputComponent,
    "durationinput": RbDurationInputComponent,
    "tagsinput": RbTagsInputComponent,
    "dynamicform": RbDynamicformComponent,
    "dynamicformeditor": RbDynamicformeditorComponent,
    "fileinput": RbFileInputComponent,
    "filedrop": RbFiledropComponent,
    "filelist": RbFilelistComponent,
    "fileset": RbFilesetComponent,
    "textarea": RbTextareaInputComponent,
    'richtext': RbRichtextInputComponent,
    "datepicker": RbDatetimeInputComponent,
    "dateinput": RbDatetimeInputComponent,
    "urlinput": RbUrlInputComponent,
    "colorinput": RbColorInputComponent,
    "passwordinput": RbPasswordInputComponent,
    "gantt": RbGanttComponent,
    "link": RbLinkComponent,
    "log": RbLogComponent,
    "map": RbMapComponent,
    "modal": RbModalComponent,
    "processactionsbutton": RbProcessactionsComponent,
    "switch": RbSwitchInputComponent,
    "table": RbTableComponent,
    "linktable": RbLinktableComponent,
    "vcollapse": RbVcollapseComponent,
    "hcollapse": RbHcollapseComponent,
    "hseparator": RbHseparatorComponent,
    "vseparator": RbVseparatorComponent,
    "spacer": RbSpacerComponent,
    "graph": RbDynamicGraphComponent,
    "calendar": RbCalendarComponent,
    "tile": RbTileComponent,
    "numbertiles": RbNumberTilesComponent,
    "stackedgraph": RbStackedGraphComponent,
    "vbargraph": RbVbarGraphComponent,
    "hbargraph": RbHbarGraphComponent,
    "timeline": RbTimelineComponent,
    "stars": RbStarsInputComponent,
    "percentinput": RbPercentInputComponent,
    "funnel":RbFunnelComponent,
    "heatmap":RbHeatmapComponent,
    "listbutton": RbActionlistComponent,
    "scroll":RbScrollComponent,
    "group": RbGroupComponent,
    "text":RbTextComponent,
    "progress": RbProgressComponent,
    "image":RbImageComponent,
    "icon":RbIconComponent,
    "selector":RbSelectorComponent,
    "repeater":RbRepeaterComponent,
    "pivot":RbPivotTableComponent
  }

export class LoadedView extends RbActivatorComponent {
    rootComponentRefs: ComponentRef<Component>[] = [];
    topSets: RbSetComponent[] = [];
    allSets: RbSetComponent[] = [];
    setsWithIds: RbSetComponent[] = [];
    tabSections: RbTabSectionComponent[] = [];
    compsWithIds: RbComponent[] = [];
    script: any = {};
    logService: LogService;

    constructor(
      public name: string,
      public title: string,
    ) {
      super();
      this.logService = AppInjector.get(LogService);
    }

    activatorInit() {}

    activatorDestroy() {}

    onDatasetEvent(event: any) {}

    onActivationEvent(state: boolean) {}

    attachTo(container: ViewContainerRef) {
      for(let item of this.rootComponentRefs) {
        container.insert(item.hostView);
      }
    }

    detachFrom(container: ViewContainerRef) {
      this.rootComponentRefs.forEach(item => {
        container.detach(container.indexOf(item.hostView))
      });
    }

    clearData() {
      for(let set of this.topSets) {
        set.clear();
      }
    }

    filterSortDataSets(dataTargets: NavigateEventDataTarget[]) {
      let targets = [...dataTargets];
      for(let dataset of this.topSets.filter(s => s.ignoretarget == false)) {
        for(let target of targets) {
          if(this.dataTargetMatches(target, dataset)) {
            dataset.filterSort({
              filter: target.filter,
              sort: target.sort,
              search: target.search,
              select: target.select
            });
            targets.splice(targets.indexOf(target), 1);
            break;
          }
        }
      }
    }

    dataTargetMatches(target: NavigateEventDataTarget, dataset: RbSetComponent) : boolean {
      if(dataset.ignoretarget == true) return false;
      if(target.datasetid != null && target.datasetid != dataset.id) return false;
      if(target.objectname != null && target.objectname != dataset.objectname) return false;
      return true;
    }

    configureComponents(compTargets: NavigateEventCompTarget[]) {
      for(let comp of this.compsWithIds) {
        for(let compTarget of compTargets) {
          if(compTarget.compid == comp.id) {
            comp.control(compTarget.data);
            break;
          }
        }
      }
    }

    extractNavigateEventCompTargets() : NavigateEventCompTarget[] {
      return this.compsWithIds.map(comp => ({compid: comp.id ?? undefined, data: comp.getControlState()})).filter(t => t.data != null);
    }

    openTab(tabid: String) {
      for(let tabsection of this.tabSections) {
        for(let tab of tabsection.tabs) {
          if(tab.id == tabid || tab.label.toLowerCase() == tabid.toLowerCase()) {
            tabsection.selectTab(tab);
          }
        }
      }
    }

    getCurrentlyOpenTab(): string | undefined {
      for(let tabsection of this.tabSections) {
        for(let tab of tabsection.tabs) {
          if(tabsection.isTabActive(tab)) {
            return tab.id ?? tab.label;
          }
        }
      }
    }

    forceRefresh() {
      for(let dataset of this.topSets) {
        dataset.refreshData(true);
      }
    }

    getTopActiveDatasets() : RbDatasetComponent[] {
        let ret = [];
        for(let set of this.topSets) {
            if(set instanceof RbDatasetComponent && set.active) {
                ret.push(set);
            }
        }
        return ret;
    }

    extractNavigateEventDataTargets() : NavigateEventDataTarget[] {
      let ret: NavigateEventDataTarget[] = [];
      for(let set of this.topSets) {
        if(set instanceof RbDatasetComponent) {
          if(set.userFilter != null || set.userSearch != null || set.userSort != null) {
            ret.push({
              datasetid: set.id ?? undefined,
              objectname: set.objectname,
              filter: set.userFilter,
              search: set.userSearch,
              sort: set.userSort
            });
          }
        }
      }
      return ret;
    }

    getSet(id: string): RbSetComponent {
      return this.setsWithIds.find(s => s.id == id);
    }

    getComp(id: string): RbComponent {
      return this.compsWithIds.find(s => s.id == id);
    }

    callFunction(id, ...params) : any {
      let scriptkey = null;
      let functionName = null;
      if(id.indexOf(".") > -1) {
        let split = id.split(".");
        scriptkey = split[0];
        functionName = split[1];
      } else {
        scriptkey = Object.keys(this.script)[0];
        functionName = id;
      }
      if(scriptkey != null && functionName != null && this.script[scriptkey][functionName] != null) {
        return this.script[scriptkey][functionName](...params);
      }
    }
  }
