import { createRef } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Separator } from "./separator";

afterEach(cleanup);

describe("Separator", () => {
  it("renders horizontal orientation by default with decorative attribute", () => {
    const { container } = render(<Separator />);
    const separator = container.firstChild as HTMLElement;

    expect(separator).toBeInTheDocument();
    expect(separator.getAttribute("data-orientation")).toBe("horizontal");
    expect(separator.className).toContain("h-[1px]");
    expect(separator.className).toContain("w-full");
  });

  it("renders vertical orientation when specified", () => {
    const { container } = render(<Separator orientation="vertical" />);
    const separator = container.firstChild as HTMLElement;

    expect(separator.getAttribute("data-orientation")).toBe("vertical");
    expect(separator.className).toContain("w-[1px]");
    expect(separator.className).toContain("h-full");
  });

  it("forwards ref to the separator element", () => {
    const ref = createRef<HTMLDivElement>();
    render(<Separator ref={ref} />);

    expect(ref.current).toBeInstanceOf(HTMLDivElement);
  });
});
