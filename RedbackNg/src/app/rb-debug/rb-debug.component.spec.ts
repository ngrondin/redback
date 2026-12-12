import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { NavigateService } from 'app/services/navigate.service';
import { RbIconComponent } from 'app/rb-icon/rb-icon.component';
import { RbClickableComponent } from 'app/clickable/rb-clickable/rb-clickable.component';

import { RbDebugComponent } from './rb-debug.component';

describe('RbDebugComponent', () => {
  let component: RbDebugComponent;
  let fixture: ComponentFixture<RbDebugComponent>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      declarations: [ RbDebugComponent, RbIconComponent, RbClickableComponent ],
      providers: [
        {provide: MatDialogRef, useValue: {close: () => {}}},
        {provide: MAT_DIALOG_DATA, useValue: {}},
        {provide: NavigateService, useValue: {getLoadedViews: () => [], getCurrentViewName: () => ""}}
      ]
    })
    .compileComponents();
  }));

  beforeEach(() => {
    fixture = TestBed.createComponent(RbDebugComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});