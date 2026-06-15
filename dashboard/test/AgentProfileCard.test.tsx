import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { AgentProfileCard } from "@/components/AgentProfileCard";
import { mockAgentProfile } from "@/lib/fixtures";

describe("AgentProfileCard", () => {
  it("renders bond, score, coverage cap and ERC-8004 identity", () => {
    render(
      <AgentProfileCard
        name="VERA"
        bond={mockAgentProfile.bond}
        score={mockAgentProfile.score}
        coverageCap={mockAgentProfile.coverageCap}
        identityURI={mockAgentProfile.identityURI}
        owner={mockAgentProfile.owner}
      />,
    );
    expect(screen.getByText("VERA")).toBeInTheDocument();
    expect(screen.getByTestId("profile-bond")).toHaveTextContent("5.00");
    expect(screen.getByTestId("profile-score")).toHaveTextContent("74.2%");
    expect(screen.getByTestId("profile-coverage")).toHaveTextContent("2.00");
    expect(screen.getByTestId("profile-identity")).toHaveTextContent(
      "erc8004://mantle/vera",
    );
  });

  it("shows an ERC-8004 badge", () => {
    render(
      <AgentProfileCard
        name="VERA"
        bond={0n}
        score={0n}
        coverageCap={0n}
        identityURI="erc8004://x"
        owner={mockAgentProfile.owner}
      />,
    );
    expect(screen.getByText("ERC-8004")).toBeInTheDocument();
  });
});
