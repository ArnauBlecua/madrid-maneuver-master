import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FaultSimulatorModal } from "./FaultSimulatorModal";

afterEach(cleanup);

describe("FaultSimulatorModal (Pruebas del simulador de autoescuela)", () => {
  it("no se renderiza cuando isOpen es false", () => {
    const { queryByRole } = render(
      <FaultSimulatorModal isOpen={false} onClose={() => {}} />
    );
    expect(queryByRole("dialog")).toBeNull();
  });

  it("se renderiza correctamente al estar abierto y muestra pestañas clave", () => {
    const { getByRole, getByText } = render(
      <FaultSimulatorModal isOpen={true} onClose={() => {}} />
    );

    const dialog = getByRole("dialog");
    expect(dialog).toBeInTheDocument();
    expect(getByText(/Auditoría y Pruebas DGT/i)).toBeInTheDocument();
    expect(getByText(/Batería de Reglas/i)).toBeInTheDocument();
    expect(getByText(/Voz del Examinador/i)).toBeInTheDocument();
    expect(getByText(/Faltas en Vivo/i)).toBeInTheDocument();
  });

  it("cambia entre pestañas de voz y faltas en vivo", () => {
    const { getByText, queryByText } = render(
      <FaultSimulatorModal isOpen={true} onClose={() => {}} />
    );

    const voiceTab = getByText(/Voz del Examinador/i);
    fireEvent.click(voiceTab);
    expect(getByText(/Prueba los avisos acústicos de la síntesis de voz/i)).toBeInTheDocument();

    const liveTab = getByText(/Faltas en Vivo/i);
    fireEvent.click(liveTab);
    expect(getByText(/Inyecta faltas en tiempo real/i)).toBeInTheDocument();
  });

  it("permite llamar al callback de cierre", () => {
    const handleClose = vi.fn();
    const { getByRole } = render(
      <FaultSimulatorModal isOpen={true} onClose={handleClose} />
    );

    const closeBtn = getByRole("button", { name: "Cerrar modal de pruebas" });
    fireEvent.click(closeBtn);
    expect(handleClose).toHaveBeenCalledTimes(1);
  });
});
