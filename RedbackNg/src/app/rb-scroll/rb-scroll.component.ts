import { AfterContentInit, Component, ElementRef, EventEmitter, HostListener, Output, ViewChild, ViewContainerRef } from '@angular/core';
import { RbContainerComponent } from 'app/abstract/rb-container';
import { DragService } from 'app/services/drag.service';
import { Animator } from 'app/helpers';

@Component({
  selector: 'rb-scroll',
  templateUrl: './rb-scroll.component.html',
  styleUrls: ['./rb-scroll.component.css']
})
export class RbScrollComponent  extends RbContainerComponent implements AfterContentInit {
  contentInitiated: boolean = false;
  isOverVTrack: boolean = false;
  isOverHTrack: boolean = false;
  draggingVThumb: boolean = false;
  draggingHThumb: boolean = false;
  showVTrack: boolean = false;
  showHTrack: boolean = false;
  vThumbLength: number = 0;
  hThumbLength: number = 0;
  vThumbPosition: number = 0;
  hThumbPosition: number = 0;

  @ViewChild('scroller', { read: ViewContainerRef, static: true }) scroller!: ViewContainerRef;
  @ViewChild('content', { read: ViewContainerRef, static: true }) content!: ViewContainerRef;
  @Output() rbscroll: EventEmitter<any> = new EventEmitter();
  
  constructor(
    public element: ElementRef,
    public dragService: DragService
  ) {
    super();
  }

  ngAfterContentInit() {
    this.contentInitiated = true;    
    (new ResizeObserver((entries) => this.onResize(entries))).observe(this.scroller.element.nativeElement);
    (new ResizeObserver((entries) => this.onResize(entries))).observe(this.content.element.nativeElement);
  }

  containerInit() {
  }

  containerDestroy() {
  }

  onDatasetEvent(event: any) {
  }

  onActivationEvent(state: boolean) {
  }

  get vThumbBig() {
    return this.isOverVTrack || this.draggingVThumb;
  }

  get hThumbBig() {
    return this.isOverHTrack || this.draggingHThumb;
  }

  get isDragging() {
    return this.dragService.isDragging;
  }

  onResize(event: any) {
    let scrollTop = this.scroller.element.nativeElement.scrollTop;
    let scrollLeft = this.scroller.element.nativeElement.scrollLeft;
    let scrollerH = this.scroller.element.nativeElement.clientHeight;
    let scrollerW = this.scroller.element.nativeElement.clientWidth;
    let contentH = this.content.element.nativeElement.clientHeight;
    let contentW = this.content.element.nativeElement.clientWidth;
    this.showVTrack = contentH > scrollerH;
    this.showHTrack = contentW > scrollerW;
    this.vThumbLength = Math.max(40, scrollerH * (scrollerH / contentH));
    this.hThumbLength = Math.max(40, scrollerW * (scrollerW / contentW));
    this.calcThumbPositions();
  }

  overVTrack() {
    this.isOverVTrack = true;
  }

  overHTrack() {
    this.isOverHTrack = true;
  }

  outVTrack() {
    this.isOverVTrack = false;
  }

  outHTrack() {
    this.isOverHTrack = false;
  }

  startVThumbDrag(event: any) {
    this.draggingVThumb = true;
    let controller = this;
    let startClientY = event.clientY;
    let startScrollTop = this.scroller.element.nativeElement.scrollTop;
    let scrollerH = this.scroller.element.nativeElement.clientHeight;
    let contentH = this.content.element.nativeElement.clientHeight;
    let scrollerNativeElement = this.scroller.element.nativeElement;
    var whileMove = function(event: any) {
      let clientDelta = event.clientY - startClientY;
      let scrollDelta = clientDelta * (contentH / scrollerH);
      scrollerNativeElement.scrollTop = Math.round(startScrollTop + scrollDelta);
    }
    var endMove = function () {
      window.removeEventListener('mousemove', whileMove);
      window.removeEventListener('mouseup', endMove);
      controller.draggingVThumb = false;
    };
    event.stopPropagation(); 
    window.addEventListener('mousemove', whileMove);
    window.addEventListener('mouseup', endMove);   
  }

  startHThumbDrag(event: any) {
    this.draggingHThumb = true;
    let controller = this;
    let startClientX = event.clientX;
    let startScrollLeft = this.scroller.element.nativeElement.scrollLeft;
    let scrollerW = this.scroller.element.nativeElement.clientWidth;
    let contentW = this.content.element.nativeElement.clientWidth;
    let scrollerNativeElement = this.scroller.element.nativeElement;
    var whileMove = function(event: any) {
      let clientDelta = event.clientX - startClientX;
      let scrollDelta = clientDelta * (contentW / scrollerW);
      scrollerNativeElement.scrollLeft = Math.round(startScrollLeft + scrollDelta);
    }
    var endMove = function () {
      window.removeEventListener('mousemove', whileMove);
      window.removeEventListener('mouseup', endMove);
      controller.draggingHThumb = false;
    };
    event.stopPropagation(); 
    window.addEventListener('mousemove', whileMove);
    window.addEventListener('mouseup', endMove);   
  }


  onScroll(event: any) {
    this.rbscroll.emit(event);
    this.calcThumbPositions();
  }

  calcThumbPositions() {
    let scrollTop = this.scroller.element.nativeElement.scrollTop;
    let scrollLeft = this.scroller.element.nativeElement.scrollLeft;
    let scrollerH = this.scroller.element.nativeElement.clientHeight;
    let scrollerW = this.scroller.element.nativeElement.clientWidth;
    let contentH = this.content.element.nativeElement.clientHeight;
    let contentW = this.content.element.nativeElement.clientWidth;
    this.vThumbPosition = scrollerH * (scrollTop / contentH);
    this.hThumbPosition = scrollerW * (scrollLeft / contentW);
  }

  public scrollToBottom() {
    setTimeout(() => {
      this.scroller.element.nativeElement.scrollTop = this.scroller.element.nativeElement.scrollHeight;
    }, 10);
  }

  public scrollToHPos(left: number, animate = false) {
    this.scrollToPos(this.scroller.element.nativeElement.scrollTop, left, animate);
  }

  public scrollToVPos(top: number, animate = false) {
    this.scrollToPos(top, this.scroller.element.nativeElement.scrollLeft, animate);
  }

  public scrollToPos(top: number, left: number, animate = false) {
    const element = this.scroller.element.nativeElement;
    left = Math.max(0, Math.min(left, element.scrollWidth - element.clientWidth));
    top = Math.max(0, Math.min(top, element.scrollHeight - element.clientHeight));
    if (animate) {
      const startLeft = element.scrollLeft;
      const startTop = element.scrollTop;
      const distanceLeft = left - startLeft;
      const distanceTop = top - startTop;
      const dur = 1000;
      new Animator((prog) => {
        const eased = prog < 0.5 ? 4 * prog * prog * prog : 1 - Math.pow(-2 * prog + 2, 3) / 2;
        element.scrollLeft = Math.round(startLeft + distanceLeft * eased);
        element.scrollTop = Math.round(startTop + distanceTop * eased);
      }, dur);
    } else {
      setTimeout(() => {
        element.scrollLeft = left;
        element.scrollTop = top;
      }, 10);
    }
  }

  public getContentHeight() : number {
    return this.content.element.nativeElement.clientHeight;
  }

  public getContentWidth() : number {
    return this.content.element.nativeElement.clientWidth;
  }
}
