import { Pipe, PipeTransform } from '@angular/core';
import { displayName } from '@shared/models/display-name';

/** `{{ client.firstName | displayName }}`: « khalil » shown « Khalil » (see {@link displayName}). Display only. */
@Pipe({ name: 'displayName', standalone: true })
export class DisplayNamePipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return displayName(value);
  }
}
