import { Inject } from '@angular/core';
import { Component, OnInit } from '@angular/core';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { DialogOption } from 'app/services/dialog.service';

@Component({
  selector: 'rb-getstringdialog',
  templateUrl: './rb-getstringdialog.component.html',
  styleUrls: ['./rb-dialog.component.css']
})
export class RbGetStringDialogComponent implements OnInit {
  text: string;
  label: string;
  value: string;
  changed: boolean;
  
  constructor(
    public dialogRef: MatDialogRef<RbGetStringDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: any
  ) { }

  ngOnInit(): void {
    this.text = this.data.text;
    this.label = this.data.label ?? '';
  }

  ngOnDestroy(): void {
    if(this.data.onclose != null) {
      this.data.onclose();
    }
  }

  clickOk() {
    this.dialogRef.close();
    this.data.ok(this.value)
  }

  clickCancel() {
    this.dialogRef.close();
    this.data.cancel();
  }

}
