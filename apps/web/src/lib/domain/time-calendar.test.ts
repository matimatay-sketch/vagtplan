import { describe, expect, it } from "vitest";
import {
  atMinute,
  changeEntry,
  minuteOfDay,
  postingColor,
  segmentsOf,
  shiftWall,
  snap,
} from "./time-calendar";

// Copenhagen: winter UTC+1, summer UTC+2 (DST starts 2027-03-28, ends 2027-10-31).
describe("snap", () => {
  it("rounds to the nearest quarter", () => {
    expect(snap(7)).toBe(0);
    expect(snap(8)).toBe(15);
    expect(snap(52)).toBe(45);
    expect(snap(53)).toBe(60);
  });
});

describe("atMinute and minuteOfDay", () => {
  it("is local wall-clock time", () => {
    expect(atMinute("2027-01-11", 8 * 60)).toBe("2027-01-11T07:00:00.000Z");
    expect(atMinute("2027-06-14", 8 * 60)).toBe("2027-06-14T06:00:00.000Z");
    expect(minuteOfDay("2027-06-14T06:30:00.000Z")).toBe(8 * 60 + 30);
  });
  it("rolls past midnight to the next day", () => {
    expect(atMinute("2027-01-11", 24 * 60)).toBe("2027-01-11T23:00:00.000Z");
    expect(atMinute("2027-01-11", 25 * 60)).toBe("2027-01-12T00:00:00.000Z");
  });
  it("keeps the wall clock across the change to summer time", () => {
    // Saturday 08:00 (UTC+1) moved one day is Sunday 08:00 (UTC+2).
    expect(shiftWall("2027-03-27T07:00:00.000Z", 1, 0)).toBe("2027-03-28T06:00:00.000Z");
  });
});

describe("segmentsOf", () => {
  const week = ["2027-01-11", "2027-01-12", "2027-01-13"];
  it("is one part within a day", () => {
    expect(segmentsOf("2027-01-11T07:00:00Z", "2027-01-11T15:30:00Z", week)).toEqual([
      { date: "2027-01-11", from: 480, to: 990, first: true, last: true },
    ]);
  });
  it("splits at midnight", () => {
    expect(segmentsOf("2027-01-11T21:00:00Z", "2027-01-12T05:00:00Z", week)).toEqual([
      { date: "2027-01-11", from: 22 * 60, to: 1440, first: true, last: false },
      { date: "2027-01-12", from: 0, to: 6 * 60, first: false, last: true },
    ]);
  });
  it("ends exactly at midnight without an empty part", () => {
    expect(segmentsOf("2027-01-11T21:00:00Z", "2027-01-11T23:00:00Z", week)).toEqual([
      { date: "2027-01-11", from: 22 * 60, to: 1440, first: true, last: false },
    ]);
  });
  it("leaves out days not shown", () => {
    expect(segmentsOf("2027-01-13T21:00:00Z", "2027-01-14T05:00:00Z", week)).toEqual([
      { date: "2027-01-13", from: 22 * 60, to: 1440, first: true, last: false },
    ]);
  });
});

describe("changeEntry", () => {
  const entry = {
    start: "2027-01-11T07:00:00.000Z", // 08:00
    end: "2027-01-11T15:00:00.000Z", // 16:00
    breaks: [
      { start_at: "2027-01-11T11:00:00.000Z", minutes: 30, paid: false },
      { start_at: null, minutes: 15, paid: true },
    ],
    postings: [
      {
        values: { d: "a" },
        start_at: "2027-01-11T07:00:00.000Z",
        end_at: "2027-01-11T09:00:00.000Z",
        minutes: null,
      },
      { values: { d: "b" }, start_at: null, end_at: null, minutes: null },
    ],
  };

  it("moves breaks and spans with the registration", () => {
    const next = changeEntry(entry, {
      start: "2027-01-12T08:00:00.000Z", // next day 09:00
      end: "2027-01-12T16:00:00.000Z",
    });
    expect(next.breaks).toEqual([
      { start_at: "2027-01-12T12:00:00.000Z", minutes: 30, paid: false },
      { start_at: null, minutes: 15, paid: true },
    ]);
    expect(next.postings[0]).toMatchObject({
      start_at: "2027-01-12T08:00:00.000Z",
      end_at: "2027-01-12T10:00:00.000Z",
    });
    expect(next.postings[1]).toEqual(entry.postings[1]);
  });

  it("keeps the wall clock when moved across the change to summer time", () => {
    const sat = {
      start: "2027-03-27T07:00:00.000Z", // Sat 08:00 (UTC+1)
      end: "2027-03-27T15:00:00.000Z",
      breaks: [{ start_at: "2027-03-27T11:00:00.000Z", minutes: 30, paid: false }],
      postings: [],
    };
    // Sunday 08:00–16:00 is 06:00–14:00 UTC: the same length.
    const next = changeEntry(sat, {
      start: "2027-03-28T06:00:00.000Z",
      end: "2027-03-28T14:00:00.000Z",
    });
    expect(next.breaks[0]!.start_at).toBe("2027-03-28T10:00:00.000Z"); // 12:00 local
  });

  it("cuts spans and drops breaks outside when resized", () => {
    const next = changeEntry(entry, {
      start: "2027-01-11T08:00:00.000Z", // 09:00
      end: "2027-01-11T11:00:00.000Z", // 12:00
    });
    expect(next.breaks).toEqual([{ start_at: null, minutes: 15, paid: true }]);
    expect(next.postings).toEqual([
      {
        values: { d: "a" },
        start_at: "2027-01-11T08:00:00.000Z",
        end_at: "2027-01-11T09:00:00.000Z",
        minutes: null,
      },
      entry.postings[1],
    ]);
  });

  it("removes a span that falls outside after a resize", () => {
    const next = changeEntry(entry, {
      start: "2027-01-11T09:00:00.000Z",
      end: "2027-01-11T15:00:00.000Z",
    });
    expect(next.postings).toEqual([entry.postings[1]]);
    expect(next.breaks[0]).toEqual(entry.breaks[0]);
  });
});

describe("postingColor", () => {
  it("is stable and independent of key order", () => {
    expect(postingColor({ a: "1", b: "2" })).toBe(postingColor({ b: "2", a: "1" }));
    expect(postingColor({})).toBeNull();
    const c = postingColor({ a: "1" })!;
    expect(c).toBeGreaterThanOrEqual(0);
    expect(c).toBeLessThan(8);
  });
});
