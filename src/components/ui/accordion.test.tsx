import { createRef } from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "./accordion";

afterEach(cleanup);

describe("Accordion component", () => {
  it("renders accordion items and expands content on trigger click", () => {
    const { getByRole, queryByText } = render(
      <Accordion type="single" collapsible defaultValue="item-1">
        <AccordionItem value="item-1">
          <AccordionTrigger>Pregunta 1: Ceda el paso</AccordionTrigger>
          <AccordionContent>Debes aminorar la marcha y ceder a la derecha.</AccordionContent>
        </AccordionItem>
        <AccordionItem value="item-2">
          <AccordionTrigger>Pregunta 2: Stop</AccordionTrigger>
          <AccordionContent>Detención completa obligatoria.</AccordionContent>
        </AccordionItem>
      </Accordion>,
    );

    const trigger1 = getByRole("button", { name: /Pregunta 1/i });
    const trigger2 = getByRole("button", { name: /Pregunta 2/i });

    expect(trigger1).toBeInTheDocument();
    expect(trigger2).toBeInTheDocument();

    // Item 1 is open by default
    expect(trigger1.getAttribute("data-state")).toBe("open");

    // Click item 2 to open it
    fireEvent.click(trigger2);
    expect(trigger2.getAttribute("data-state")).toBe("open");
    expect(trigger1.getAttribute("data-state")).toBe("closed");
  });

  it("forwards ref to AccordionItem, Trigger and Content", () => {
    const itemRef = createRef<HTMLDivElement>();
    const triggerRef = createRef<HTMLButtonElement>();
    const contentRef = createRef<HTMLDivElement>();

    render(
      <Accordion type="single" collapsible defaultValue="test">
        <AccordionItem ref={itemRef} value="test">
          <AccordionTrigger ref={triggerRef}>Examen</AccordionTrigger>
          <AccordionContent ref={contentRef}>Resultado</AccordionContent>
        </AccordionItem>
      </Accordion>,
    );

    expect(itemRef.current).toBeInstanceOf(HTMLDivElement);
    expect(triggerRef.current).toBeInstanceOf(HTMLButtonElement);
    expect(contentRef.current).toBeInstanceOf(HTMLDivElement);
  });
});
