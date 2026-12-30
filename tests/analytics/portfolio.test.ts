import { summarise } from "@/analytics/portfolio";

test("adds up a portfolio", () => {
  const holdings = [
    { investedValue: 5000, currentValue: 9561.64 },
    { investedValue: 8000, currentValue: 10956.66 },
  ];
  expect(summarise(holdings)).toEqual({ invested: 13000, current: 20518.3, gain: 7518.3, gainPercent: 57.83 });
});

test("shows a loss as negative", () => {
  expect(summarise([{ investedValue: 200, currentValue: 150 }])).toMatchObject({ gain: -50, gainPercent: -25 });
});

test("an empty portfolio has no percentage", () => {
  expect(summarise([])).toEqual({ invested: 0, current: 0, gain: 0, gainPercent: null });
});
