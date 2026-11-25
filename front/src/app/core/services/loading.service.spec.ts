import { LoadingService } from './loading.service';

describe('LoadingService', () => {
  it('keeps the loader visible until every concurrent request finishes', () => {
    const service = new LoadingService();
    let visible = false;
    service.loading$.subscribe(value => visible = value);
    service.show();
    service.show();
    service.hide();
    expect(visible).toBeTrue();
    service.hide();
    expect(visible).toBeFalse();
  });
});
