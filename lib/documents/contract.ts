// Cláusulas por defecto del contrato. Se pueden reescribir en Configuración.
// Marcadores: {SENAL} = % de señal, {BANDA} = nombre de la banda.
export const DEFAULT_CONTRACT_TERMS = `1. Objeto. {BANDA} se compromete a realizar la actuación musical descrita en este contrato, en la fecha, horario y lugar indicados.
2. Precio y forma de pago. Para reservar la fecha, el cliente abonará una señal del {SENAL} % del precio total a la firma de este contrato. El resto se abonará como máximo el día de la actuación, antes de su inicio, por transferencia o en efectivo.
3. Reserva. La fecha no queda reservada hasta que se recibe la señal. Mientras tanto, la banda puede aceptar otros compromisos para ese día.
4. Cancelación por parte del cliente. Si el cliente cancela, la señal no se devuelve. Si cancela con menos de 30 días de antelación, deberá abonar además el 50 % del importe restante.
5. Cancelación por parte de la banda. Si la banda no puede actuar por causa que le sea imputable, devolverá íntegramente las cantidades recibidas. En caso de enfermedad o causa justificada, intentará ofrecer una alternativa de calidad similar antes de cancelar.
6. Fuerza mayor. Ninguna de las partes será responsable si la actuación no puede celebrarse por causas de fuerza mayor (meteorología extrema, decisiones de la autoridad, etc.). En ese caso se buscará una nueva fecha y, si no es posible, se devolverá la señal.
7. Necesidades técnicas. El cliente facilitará un espacio adecuado, a cubierto si la actuación es en exterior, y una toma de corriente de 220 V cercana al escenario, así como acceso para la carga y descarga del material con al menos 2 horas de antelación.
8. Horario. Si el horario de actuación se alarga a petición del cliente, las horas adicionales se facturarán según la tarifa vigente de la banda.
9. Derechos de autor. Los trámites y pagos a entidades de gestión de derechos de autor (SGAE u otras) que, en su caso, procedan, corresponden al organizador del evento salvo acuerdo por escrito.
10. Datos personales. Los datos del cliente se usarán solo para gestionar esta actuación y no se cederán a terceros.`;

export function renderTerms(template: string | null | undefined, bandName: string, depositPercent: number) {
  return (template?.trim() ? template : DEFAULT_CONTRACT_TERMS)
    .replaceAll("{SENAL}", String(depositPercent).replace(".", ","))
    .replaceAll("{BANDA}", bandName);
}
