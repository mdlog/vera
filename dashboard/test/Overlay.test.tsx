import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Overlay } from "@/components/Overlay";
import { mockAgentProfile, mockLeaderboard, mockDecisions, mockThesisByHash } from "@/lib/fixtures";

describe("Overlay", () => {
  it("renders a compact bar with VERA score, bond and live PnL", () => {
    render(
      <Overlay
        score={mockAgentProfile.score}
        bond={mockAgentProfile.bond}
        coverageCap={mockAgentProfile.coverageCap}
        leaderboard={mockLeaderboard}
        latest={mockDecisions.find((d) => d.revealed)!}
        thesisByHash={mockThesisByHash}
      />,
    );
    expect(screen.getByTestId("overlay-root")).toBeInTheDocument();
    expect(screen.getByTestId("overlay-score")).toHaveTextContent("74.2%");
    expect(screen.getByTestId("overlay-bond")).toHaveTextContent("5.00");
    expect(screen.getByTestId("overlay-vera-pnl")).toHaveTextContent("4.80%");
    expect(screen.getByTestId("overlay-bench-pnl")).toHaveTextContent("6.10%");
  });

  it("renders the latest revealed thesis snippet", () => {
    render(
      <Overlay
        score={mockAgentProfile.score}
        bond={mockAgentProfile.bond}
        coverageCap={mockAgentProfile.coverageCap}
        leaderboard={mockLeaderboard}
        latest={mockDecisions.find((d) => d.revealed)!}
        thesisByHash={mockThesisByHash}
      />,
    );
    expect(screen.getByTestId("overlay-thesis")).toHaveTextContent(
      "reclaimed the 4h demand zone",
    );
  });

  it("has a transparent background class for OBS keying", () => {
    render(
      <Overlay
        score={0n}
        bond={0n}
        coverageCap={0n}
        leaderboard={mockLeaderboard}
        latest={null}
        thesisByHash={{}}
      />,
    );
    expect(screen.getByTestId("overlay-root").className).toContain(
      "bg-transparent",
    );
  });
});
