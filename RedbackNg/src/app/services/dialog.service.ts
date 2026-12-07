
import { Injectable, Injector } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { RbActionDialogComponent } from 'app/rb-dialog/rb-actiondialog.component';
import { RbGetStringDialogComponent } from 'app/rb-dialog/rb-getstringdialog.component';
import { Overlay } from 'ngx-toastr';

type DialogCallbackFunction = () => void;

export class DialogOption {
  label: string;
  focus: boolean = false;
  callback: DialogCallbackFunction;
}

@Injectable({
  providedIn: 'root'
})
export class DialogService {
  tooltipElement: any;

  constructor(
    public injector: Injector,
    public overlay: Overlay,
    public dialog: MatDialog
  ) { }

  public openDialog(text: string, options: DialogOption[], closecallback?: DialogCallbackFunction) {
    let dialogRef = this.dialog.open(RbActionDialogComponent, {
      data: {
        text: text,
        options: options,
        onclose: closecallback
      },
      autoFocus: false,
      restoreFocus: false
    });
  }

  public getStringInputDialog(text: string, label: string): Promise<string> {
    return new Promise((resolve, reject) => { 
      this.dialog.open(RbGetStringDialogComponent, {
        data:{
          text: text,
          label: label,
          ok: (value) =>  resolve(value),
          cancel: () => reject()
        },
        autoFocus: false,
        restoreFocus: false      
      }) 
    });
  }

  public showTooltip(text: string, related: any, position: string) {
    this.hideTooltip();
    let tgt = related;
    let top = 0;
    let left = 0;
    while(tgt != null) {
      top = top + tgt.offsetTop - tgt.scrollTop;
      left = left + tgt.offsetLeft - tgt.scrollLeft;
      tgt = tgt.offsetParent;
    }
    let div = document.createElement("div");
    div.innerHTML = text;
    div.className = "rb-tip";
    if(top > 0 && left > 0) {
      if(position == "below") {
        div.style.top = (top + related.clientHeight) + "px";
        div.style.left = (left + 0) + "px";
        div.style["max-width"] = Math.max(150, related.clientWidth) + "px";
      } else if(position == "right") {
        div.style.top = (top ) + "px";
        div.style.left = (left + related.clientWidth) + "px";
      } 
      document.body.appendChild(div);
      this.tooltipElement = div;
    }
  }

  public hideTooltip() {
    if(this.tooltipElement != null) {
      document.body.removeChild(this.tooltipElement);
      this.tooltipElement = null;
    }
  }

}
