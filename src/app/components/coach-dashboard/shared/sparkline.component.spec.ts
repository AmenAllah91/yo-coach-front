import { TestBed } from '@angular/core/testing';
import { SparklineComponent, sparkCoordinates } from './sparkline.component';

describe('SparklineComponent (2026-12-28)', () => {
  it('places the points from left to right, the highest value at the top', () => {
    const coordinates = sparkCoordinates([{ value: 0, title: '' }, { value: 50, title: '' }, { value: 100, title: '' }], 0, 100);
    expect(coordinates.map((c) => c.x)).toEqual([0, 50, 100]);
    expect(coordinates[0].y).toBe(25);
    expect(coordinates[2].y).toBe(3);
    // A flat series sits in the middle.
    expect(sparkCoordinates([{ value: 7, title: '' }, { value: 7, title: '' }]).map((c) => c.y)).toEqual([14, 14]);
  });

  it('fits the scale to the values, at least minSpan high and within floor and ceil', () => {
    // 60 → 70 (10 points) on a scale at least 20 high: 55..75, the curve uses half of the height.
    const fitted = sparkCoordinates([{ value: 60, title: '' }, { value: 70, title: '' }], 0, 100, 20);
    expect(fitted[0].y).toBe(19.5);
    expect(fitted[1].y).toBe(8.5);
    // 95 → 100 near the ceiling: 80..100, never above 100.
    const top = sparkCoordinates([{ value: 95, title: '' }, { value: 100, title: '' }], 0, 100, 20);
    expect(top[1].y).toBe(3);
    expect(top[0].y).toBe(8.5);
  });

  it('breaks the line on a missing week and draws nothing under 2 known values', () => {
    const fixture = TestBed.createComponent(SparklineComponent);
    const spark = fixture.componentInstance;
    spark.points = [{ value: 40, title: 'a' }, { value: null, title: 'b' }, { value: 60, title: 'c' }, { value: 80, title: 'd' }];
    spark.floor = 0;
    spark.ceil = 100;
    spark.ngOnChanges();
    expect(spark.line.match(/M/g)?.length).toBe(2);
    expect(spark.area).withContext('no area under a broken line').toBe('');
    expect(spark.hits.map((h) => h.title)).toEqual(['a', 'b', 'c', 'd']);
    expect(spark.dot?.x).toBe(100);

    spark.points = [{ value: 40, title: 'a' }, { value: null, title: 'b' }];
    spark.ngOnChanges();
    expect(spark.line).toBe('');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('svg')).toBeNull();
  });
});
