import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";

// recharts renders to <svg> via ResizeObserver which jsdom lacks; mock it to
// a deterministic DOM that asserts the data we pass through.
vi.mock("recharts", () => {
  const Chart = ({ children }: { children?: React.ReactNode }) =>
    React.createElement("div", { "data-testid": "chart" }, children);
  const Container = ({ children }: { children?: React.ReactNode }) =>
    React.createElement("div", null, children);
  const Line = ({ dataKey }: { dataKey: string }) =>
    React.createElement("div", { "data-testid": "line", "data-key": dataKey });
  const Noop = () => null;
  return {
    ResponsiveContainer: Container,
    LineChart: Chart,
    Line,
    XAxis: Noop,
    YAxis: Noop,
    Tooltip: Noop,
    CartesianGrid: Noop,
  };
});

import { ReputationChart } from "@/components/ReputationChart";
import { mockScoreHistory } from "@/lib/fixtures";

describe("ReputationChart", () => {
  it("renders a chart with a score line", () => {
    render(<ReputationChart history={mockScoreHistory} />);
    expect(screen.getByTestId("chart")).toBeInTheDocument();
    expect(screen.getByTestId("line")).toHaveAttribute("data-key", "score");
  });

  it("renders an empty state when there is no history", () => {
    render(<ReputationChart history={[]} />);
    expect(screen.getByTestId("reputation-empty")).toBeInTheDocument();
  });

  it("renders the current score label from the last point", () => {
    render(<ReputationChart history={mockScoreHistory} />);
    expect(screen.getByTestId("current-score")).toHaveTextContent("74.2%");
  });
});
