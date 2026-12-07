import { Injectable, Injector } from '@angular/core';
import { ApiService } from './api.service';
import { MatDialog } from '@angular/material/dialog';
import { RbReportlistComponent } from '../rb-reportlist/rb-reportlist.component';
import { filter } from 'rxjs';
import { DialogService } from './dialog.service';

@Injectable({
  providedIn: 'root'
})
export class ReportService {

  constructor(
    private apiService: ApiService,
    private dialogService: DialogService,
    public injector: Injector,
    public dialog: MatDialog
  ) { }

  public popupReportList(category: String, filterData: any) {
    let dialogRef = this.dialog.open(RbReportlistComponent, {
      data: {
        category: category,
        filterData: filterData
      }
    });
  }

  public async launchReport(name: String, domain: String, filterData: any, async: boolean) {
    let data: any = {
      report: name,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone
    };

    if(Array.isArray(filterData)) {
      data.sets = JSON.stringify(filterData);
    } else {
      data.object = filterData.object;
      if(filterData.uid != null) {
        data.uid = filterData.uid;
      } 
      if(filterData.filter != null) {
        data.filter = JSON.stringify(filterData.filter);
      }
      if(filterData.search != null) {
        data.search = filterData.search;
      }
      if(filterData.sort != null) {
        data.sort = JSON.stringify(filterData.sort);
      }
    }
    if(domain != null) {
      data.domain = domain;
    }

    if(async == true) {
      let email = await this.dialogService.getStringInputDialog("This report will be sent by email once finished. Please confirm the address: ", "Email Address");
      if(email != null && email.trim() != "") {
        data.email = email;
        this.apiService.produceAsync(data).subscribe((json) => {
          this.dialogService.openDialog("The report is running, it should arrive in your inbox soon",[{label:"Ok", focus:true, callback: () => {}}])
        });        
      }
    } else {
      data.action = 'produce';
      let postForm = document.createElement("form");
      postForm.target = "_blank";
      postForm.method = "POST";
      postForm.action = this.apiService.baseUrl + '/' + this.apiService.reportService;
      postForm.style.display = "none";
      for (var key in data) {
         var input = document.createElement("input");
         input.type = "hidden";
         input.name = key;
         input.value = data[key];
         postForm.appendChild(input);
      }
      document.body.appendChild(postForm);
      postForm.submit();
      document.body.removeChild(postForm);
    }
  }

}
