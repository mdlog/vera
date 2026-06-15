import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";

vi.mock("recharts", () => {
  const Passthrough = ({ children }: { children?: React.ReactNode }) =>
    React.createElement("div", { "data-testid": "chart" }, children);
  const Noop = () => null;
  return {
    ResponsiveContainer: Passthrough,
    LineChart: Passthrough,
    Line: () => React.createElement("div", { "data-testid": "line", "data-key": "score" }),
    XAxis: Noop,
    YAxis: Noop,
    Tooltip: Noop,
    CartesianGrid: Noop,
  };
});

import { Dashboard } from "@/components/Dashboard";

describe("Dashboard", () => {
  it("renders all five panels from default fixtures", () => {
    render(<Dashboard />);
    expect(screen.getByTestId("agent-profile-card")).toBeInTheDocument();
    expect(screen.getByTestId("leaderboard")).toBeInTheDocument();
    expect(screen.getByTestId("decision-feed")).toBeInTheDocument();
    expect(screen.getByTestId("current-score")).toBeInTheDocument();
    expect(screen.getByTestId("timeline-step-slash")).toBeInTheDocument();
  });

  it("shows the VERA name and the buy-and-hold benchmark", () => {
    render(<Dashboard />);
    expect(screen.getAllByText("VERA").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Buy & Hold (BTC)")).toBeInTheDocument();
  });
});
