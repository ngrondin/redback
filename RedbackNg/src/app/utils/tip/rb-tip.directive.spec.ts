import { RbTipDirective } from './rb-tip.directive';
import { DialogService } from 'app/services/dialog.service';

describe('RbTipDirective', () => {
  it('should create an instance', () => {
    const dialogService = {showTooltip: () => {}, hideTooltip: () => {}} as unknown as DialogService;
    const directive = new RbTipDirective(dialogService);
    expect(directive).toBeTruthy();
  });
});