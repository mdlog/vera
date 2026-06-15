import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { Leaderboard } from "@/components/Leaderboard";
import { mockLeaderboard } from "@/lib/fixtures";

describe("Leaderboard", () => {
  it("renders VERA vs the static buy-and-hold benchmark with PnL", () => {
    render(<Leaderboard rows={mockLeaderboard} />);
    const vera = screen.getByTestId("row-VERA");
    expect(within(vera).getByText("VERA")).toBeInTheDocument();
    expect(within(vera).getByTestId("pnl")).toHaveTextContent("4.80%");
    const bench = screen.getByTestId("row-Buy & Hold (BTC)");
    expect(within(bench).getByTestId("pnl")).toHaveTextContent("6.10%");
  });

  it("renders accountability columns: bonded, score, insured for VERA", () => {
    render(<Leaderboard rows={mockLeaderboard} />);
    const vera = screen.getByTestId("row-VERA");
    expect(within(vera).getByTestId("bonded")).toHaveTextContent("Yes");
    expect(within(vera).getByTestId("score")).toHaveTextContent("74.2%");
    expect(within(vera).getByTestId("insured")).toHaveTextContent("Yes");
  });

  it("shows dashes for non-agent benchmark accountability columns", () => {
    render(<Leaderboard rows={mockLeaderboard} />);
    const bench = screen.getByTestId("row-Buy & Hold (BTC)");
    expect(within(bench).getByTestId("bonded")).toHaveTextContent("No");
    expect(within(bench).getByTestId("score")).toHaveTextContent("—");
    expect(within(bench).getByTestId("insured")).toHaveTextContent("No");
  });

  it("renders negative PnL with a leading minus", () => {
    render(
      <Leaderboard
        rows={[
          { name: "VERA", pnlBps: -250n, bonded: true, score: 600n, insured: true },
        ]}
      />,
    );
    expect(screen.getByTestId("pnl")).toHaveTextContent("-2.50%");
  });
});
