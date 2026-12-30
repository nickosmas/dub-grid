import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SectionNotice } from "@/components/ui/SectionNotice";

describe("SectionNotice", () => {
  it("carries a removal warning with the danger icon", () => {
    render(
      <SectionNotice
        messages={["Saving now removes them from the schedule. They'll keep management access."]}
      />,
    );

    const callout = screen.getByRole("note");
    expect(callout).toHaveTextContent(/saving now removes them/i);
    expect(callout.querySelector('[data-natural-icon="error"]')).toBeInTheDocument();
    expect(callout).toHaveAttribute("data-tone", "danger");
  });

  it("uses the warning tone for something that will not happen", () => {
    render(
      <SectionNotice messages={["Saving now removes them from the schedule."]} tone="warning" />,
    );

    expect(screen.getByRole("note")).toHaveAttribute("data-tone", "warning");
  });

  // The point of taking a list: a section raises one box however many things
  // it has to say, so two consequences can never render as two stacked boxes.
  it("keeps several messages inside a single box", () => {
    render(<SectionNotice messages={["First consequence.", "Second consequence."]} />);

    const callouts = screen.getAllByRole("note");
    expect(callouts).toHaveLength(1);
    expect(callouts[0]).toHaveTextContent("First consequence.");
    expect(callouts[0]).toHaveTextContent("Second consequence.");
    expect(callouts[0].querySelectorAll("svg")).toHaveLength(1);
  });

  it("renders nothing when there is nothing to say", () => {
    const { container } = render(<SectionNotice messages={[]} />);

    expect(container).toBeEmptyDOMElement();
  });
});
