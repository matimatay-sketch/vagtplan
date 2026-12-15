import { describe, expect, it } from "vitest";
import { googleRoutesBody, kmInput, meters, routeStops } from "./route-distance";
import { parseKm } from "./mileage";

describe("routeStops", () => {
  it("is from, the stops and to, trimmed and without empty stops", () => {
    expect(routeStops(" Vejle ", "Aarhus", ["", " Horsens "])).toEqual([
      "Vejle",
      "Horsens",
      "Aarhus",
    ]);
  });
  it("needs both ends", () => {
    expect(routeStops("Vejle", " ", [])).toBeNull();
    expect(routeStops("", "Aarhus", [])).toBeNull();
  });
  it("allows at most 20 stops", () => {
    expect(
      routeStops(
        "A",
        "B",
        Array.from({ length: 21 }, () => "C"),
      ),
    ).toBeNull();
  });
});

describe("kmInput", () => {
  it("rounds to 100 m and writes it as the km field takes it", () => {
    expect(kmInput(42_549)).toBe("42,5");
    expect(kmInput(42_550)).toBe("42,6");
    expect(kmInput(12_000)).toBe("12");
    expect(kmInput(1_234_560)).toBe("1234,6");
    expect(parseKm(kmInput(1_234_560))).toBe(1_234_600);
  });
  it("is at least 0,1 km", () => {
    expect(kmInput(20)).toBe("0,1");
  });
});

describe("Google Routes", () => {
  it("asks for a driving route in Denmark with the stops in between", () => {
    expect(googleRoutesBody(["Vejle", "Horsens", "Aarhus"])).toEqual({
      origin: { address: "Vejle" },
      destination: { address: "Aarhus" },
      intermediates: [{ address: "Horsens" }],
      travelMode: "DRIVE",
      regionCode: "dk",
      languageCode: "da",
    });
  });
  it("reads the distance of the first route", () => {
    expect(meters({ routes: [{ distanceMeters: 73_210 }] })).toBe(73_210);
    expect(meters({ routes: [] })).toBeNull();
    expect(meters({})).toBeNull();
    expect(meters({ routes: [{ distanceMeters: -1 }] })).toBeNull();
  });
});
