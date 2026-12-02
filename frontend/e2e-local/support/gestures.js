// Gestos reais na linha da agenda, sem tocar no código da página.

// Arrasta com o mouse do navegador (em vários passos): dx > 0 paga, dx < 0 fiado.
export async function swipe(page, row, dx) {
	await row.scrollIntoViewIfNeeded();
	const box = await row.boundingBox();
	const y = box.y + box.height / 2;
	const x = box.x + box.width / 2;
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + dx / 2, y, { steps: 6 });
	await page.mouse.move(x + dx, y, { steps: 6 });
	await page.mouse.up();
}

// Um toque como o Android envia: ponteiro e, logo depois, os eventos de mouse de compatibilidade.
export async function androidTap(row) {
	const box = await row.boundingBox();
	await row.evaluate((el, p) => {
		const base = { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, button: 0, pointerId: 1, pointerType: "touch", isPrimary: true };
		el.dispatchEvent(new PointerEvent("pointerdown", { ...base, buttons: 1 }));
		el.dispatchEvent(new PointerEvent("pointerup", { ...base, buttons: 0 }));
		el.dispatchEvent(new MouseEvent("mousedown", { ...base, buttons: 1, pointerId: undefined }));
		el.dispatchEvent(new MouseEvent("mouseup", { ...base, buttons: 0, pointerId: undefined }));
		el.dispatchEvent(new MouseEvent("click", { ...base, buttons: 0, pointerId: undefined }));
	}, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
}
