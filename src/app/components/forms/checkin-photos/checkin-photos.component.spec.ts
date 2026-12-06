import { of, throwError } from 'rxjs';
import { DocumentService } from 'app/service/document.service';
import { signedPhotoUrl } from './checkin-photos.component';

/** A check-in photo is signed like the Photos tab: the client's folder listing first, the path alone as a fallback. */
describe('check-in photo links', () => {
  let documents: jasmine.SpyObj<DocumentService>;

  beforeEach(() => {
    documents = jasmine.createSpyObj<DocumentService>('DocumentService', ['getFilesInFolder', 'simpleGenerateFileUrl', 'refreshStoredFileUrl']);
    documents.simpleGenerateFileUrl.and.returnValue(of('https://alone.test/x.jpg') as any);
  });

  const read = (stored: string) => {
    let url = '';
    signedPhotoUrl(documents, stored).subscribe(value => (url = value));
    return url;
  };

  it('takes the signed link of the client folder listing', () => {
    documents.getFilesInFolder.and.returnValue(of([
      'https://minio.test/bucket/client-progress-pictures/c1/other.jpg?sig=1',
      'https://minio.test/bucket/client-progress-pictures/c1/checkin-a1-front-1.jpg?sig=2',
    ]));

    expect(read('client-progress-pictures/c1/checkin-a1-front-1.jpg')).toBe('https://minio.test/bucket/client-progress-pictures/c1/checkin-a1-front-1.jpg?sig=2');
    expect(documents.getFilesInFolder).toHaveBeenCalledWith('client-progress-pictures/c1', true);
    expect(documents.simpleGenerateFileUrl).not.toHaveBeenCalled();
  });

  it('lists a folder once for several pictures', () => {
    documents.getFilesInFolder.and.returnValue(of(['https://m.test/b/client-progress-pictures/c2/a.jpg', 'https://m.test/b/client-progress-pictures/c2/b.jpg']));

    expect(read('client-progress-pictures/c2/a.jpg')).toContain('/a.jpg');
    expect(read('client-progress-pictures/c2/b.jpg')).toContain('/b.jpg');
    expect(documents.getFilesInFolder).toHaveBeenCalledTimes(1);
  });

  it('signs the path alone when the listing misses the file or fails', () => {
    documents.getFilesInFolder.and.returnValue(of(['https://m.test/b/client-progress-pictures/c3/other.jpg']));
    expect(read('client-progress-pictures/c3/missing.jpg')).toBe('https://alone.test/x.jpg');
    expect(documents.simpleGenerateFileUrl).toHaveBeenCalledWith('client-progress-pictures/c3/missing.jpg', true);

    documents.getFilesInFolder.and.returnValue(throwError(() => new Error('down')));
    expect(read('client-progress-pictures/c4/p.jpg')).toBe('https://alone.test/x.jpg');
  });

  it('shows a local picture as it is', () => {
    expect(read('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA');
    expect(documents.getFilesInFolder).not.toHaveBeenCalled();
  });
});
