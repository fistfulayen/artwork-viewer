import { Display } from './Display';

export default function Page() {
  const disk = (fill: string) =>
    'data:image/svg+xml,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle fill="' +
        fill +
        '" cx="50" cy="50" r="32"/></svg>',
    );
  return (
    <Display
      playlist={{ items: ['#ff7848', '#c0f1ad'].map((fill) => ({ type: 'image', source: disk(fill) })) }}
    />
  );
}
