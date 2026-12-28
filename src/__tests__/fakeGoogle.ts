import { Cell } from '../services/sheets/schema';

/** In-memory stand-in for the parts of the Sheets and Drive APIs that TrackWise calls. */
export class FakeGoogle {
  tabs = new Map<string, Cell[][]>();
  files = new Map<string, { mimeType: string; base64: string }>();
  writes = 0;
  failUploads = false;
  /** The size of every tab, if a test needs one. */
  gridSize?: { rowCount: number; columnCount: number };

  private parseRange(range: string) {
    const m = /^'?([^'!]+)'?!([A-Z]+)(\d*):([A-Z]+)(\d*)$/.exec(range);
    if (!m) throw new Error(`Unsupported range ${range}`);
    const col = (s: string) => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
    const rows = this.tabs.get(m[1]);
    if (!rows) throw new Error(`No tab ${m[1]}`);
    return { rows, c0: col(m[2]), r0: Number(m[3] || 1) - 1, c1: col(m[4]), r1: m[5] ? Number(m[5]) - 1 : Infinity };
  }

  /** Mimics USER_ENTERED: a leading apostrophe forces text, TRUE/FALSE become booleans. */
  private enter(cell: Cell): Cell {
    if (typeof cell !== 'string') return cell;
    if (cell.length > 50_000) throw new Error('Cell over 50,000 characters');
    if (cell.startsWith("'")) return cell.slice(1);
    if (cell === 'TRUE' || cell === 'FALSE') return cell === 'TRUE';
    return cell;
  }

  private put(rows: Cell[][], r: number, c0: number, values: Cell[]) {
    while (rows.length <= r) rows.push([]);
    values.forEach((v, i) => {
      while (rows[r].length <= c0 + i) rows[r].push('');
      rows[r][c0 + i] = this.enter(v);
    });
  }

  fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = decodeURIComponent(String(input));
    const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200 });
    const isPost = init?.method === 'POST';
    if (url.includes('/upload/drive/')) {
      if (this.failUploads) return new Response('no', { status: 500 });
      const m = /Content-Type: (image\/\S+)\r\nContent-Transfer-Encoding: base64\r\n\r\n([^\r]+)/.exec(String(init?.body))!;
      const id = `drivefile${String(this.files.size).padStart(4, '0')}`;
      this.files.set(id, { mimeType: m[1], base64: m[2] });
      return json({ id });
    }
    if (url.includes('/drive/v3/files/')) {
      const file = this.files.get(/files\/([^?]+)/.exec(url)![1]);
      if (!file) return new Response('gone', { status: 404 });
      return new Response(Buffer.from(file.base64, 'base64'), { headers: { 'content-type': file.mimeType } });
    }
    const body = isPost ? JSON.parse(String(init?.body)) : null;
    if (isPost) this.writes++;
    if (url.includes('values:batchGet')) {
      const ranges = [...url.matchAll(/ranges=([^&]+)/g)].map((m) => this.parseRange(m[1]));
      return json({
        valueRanges: ranges.map(({ rows, c0, c1 }) => {
          const values = rows.map((r) => r.slice(c0, c1 + 1));
          return values.length ? { values } : {};
        }),
      });
    }
    if (url.includes('values:batchClear')) {
      for (const range of body.ranges) {
        const { rows, r0, r1, c0, c1 } = this.parseRange(range);
        rows.forEach((row, r) => {
          if (r >= r0 && r <= r1) for (let c = c0; c <= Math.min(c1, row.length - 1); c++) row[c] = '';
        });
      }
      return json({});
    }
    if (url.includes('values:batchUpdate')) {
      for (const { range, values } of body.data) {
        const { rows, r0, c0 } = this.parseRange(range);
        (values as Cell[][]).forEach((v, i) => this.put(rows, r0 + i, c0, v));
      }
      return json({});
    }
    if (url.includes(':append')) {
      const { rows, c0 } = this.parseRange(/values\/(.+):append/.exec(url)![1]);
      let last = rows.length;
      while (last > 0 && rows[last - 1].every((c) => c === '')) last--;
      (body.values as Cell[][]).forEach((v, i) => this.put(rows, last + i, c0, v));
      return json({});
    }
    if (url.endsWith(':batchUpdate')) {
      for (const r of body.requests) this.tabs.set(r.addSheet.properties.title, []);
      return json({});
    }
    if (url.includes('?fields=sheets')) {
      return json({ sheets: [...this.tabs.keys()].map((title) => ({ properties: { title, gridProperties: this.gridSize } })) });
    }
    throw new Error(`Unexpected request ${url}`);
  };
}
