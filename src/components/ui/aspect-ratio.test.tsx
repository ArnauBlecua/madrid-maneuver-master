import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { AspectRatio } from "./aspect-ratio";

afterEach(cleanup);

describe("AspectRatio", () => {
  it("renders with specified ratio style and children", () => {
    const { getByTestId, container } = render(
      <div style={{ width: 400 }}>
        <AspectRatio ratio={16 / 9}>
          <img src="/test-car.png" alt="Coche de autoescuela" data-testid="car-img" />
        </AspectRatio>
      </div>,
    );

    const img = getByTestId("car-img");
    expect(img).toBeInTheDocument();
    expect(img).toHaveAttribute("src", "/test-car.png");

    // Radix AspectRatio container calculates aspect ratio wrapper
    expect(container.querySelector("[style*='padding-bottom']")).toBeInTheDocument();
  });
});
