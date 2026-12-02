import { useCallback, useState } from "react";
import { updateAppointment } from "@/lib/store";

export function useItemsDraft({ selectedAppointment, setSelectedAppointment, reload }: any) {
	const [itemDraft, setItemDraft] = useState<{ services: any[]; products: any[] }>({ services: [], products: [] });
	const [autoValueForDraft, setAutoValueForDraft] = useState(true);
	const [isSavingItems, setIsSavingItems] = useState(false);
	const [itemError, setItemError] = useState("");

	const startDraft = useCallback((appointment: any) => {
		const servicesDraft =
			Array.isArray(appointment.services) ? appointment.services : [];
		const productsDraft =
			Array.isArray(appointment.products) ? appointment.products : [];
		const itemsTotal = [...servicesDraft, ...productsDraft].reduce(
			(sum: number, item: any) => sum + Number(item.price || 0) * Number(item.quantity || 1),
			0,
		);
		const delta = Math.abs(Number(appointment.value || 0) - itemsTotal);
		setAutoValueForDraft(delta < 0.01 || Number(appointment.value || 0) === 0);
		setItemDraft({ services: servicesDraft, products: productsDraft });
		setItemError("");
	}, []);

	const updateDraftQuantity = (type: "services" | "products", id: string, quantity: number) => {
		setItemDraft((prev) => ({
			...prev,
			[type]: prev[type].map((item: any) =>
				item.id === id ? { ...item, quantity } : item,
			),
		}));
	};

	const removeDraftItem = (type: "services" | "products", id: string) => {
		setItemDraft((prev) => ({
			...prev,
			[type]: prev[type].filter((item: any) => item.id !== id),
		}));
	};

	const addDraftItem = (type: "services" | "products", item: any) => {
		setItemDraft((prev) => {
			const list = prev[type];
			const existing = list.find((entry: any) => entry.id === item.id);
			if (!existing) {
				const nextItem = {
					id: item.id,
					name: item.name,
					price: item.price,
					quantity: 1,
					...(type === "products" ?
						{
							purchase_type: item.purchase_type || "avista",
							cost_price: Number(item.cost_price || 0),
							supplier_name: item.supplier_name || "",
							seller_commission_percent: Number(
								item.seller_commission_percent || 0,
							),
						}
					:	{}),
				};
				return {
					...prev,
					[type]: [...list, nextItem],
				};
			}
			return {
				...prev,
				[type]: list.map((entry: any) =>
					entry.id === item.id ?
						{ ...entry, quantity: Number(entry.quantity || 1) + 1 }
					:	entry,
				),
			};
		});
	};

	const draftTotal = [...itemDraft.services, ...itemDraft.products].reduce(
		(sum: number, item: any) => sum + Number(item.price || 0) * Number(item.quantity || 1),
		0,
	);

	const saveDraftItems = async () => {
		if (!selectedAppointment || isSavingItems) return;
		setIsSavingItems(true);
		setItemError("");
		try {
			const payload: any = {
				services: itemDraft.services,
				products: itemDraft.products,
			};
			if (autoValueForDraft) {
				payload.value = draftTotal;
			} else {
				payload.value = Number(selectedAppointment.value || 0);
			}
			const updated = await updateAppointment(selectedAppointment.id, payload);
			setSelectedAppointment(updated);
			setItemDraft({
				services: Array.isArray(updated.services) ? updated.services : [],
				products: Array.isArray(updated.products) ? updated.products : [],
			});
			await reload();
		} catch (error: any) {
			setItemError(error?.message || "Falha ao atualizar itens.");
		} finally {
			setIsSavingItems(false);
		}
	};

	return {
		itemDraft,
		itemError,
		isSavingItems,
		draftTotal,
		setAutoValueForDraft,
		startDraft,
		updateDraftQuantity,
		removeDraftItem,
		addDraftItem,
		saveDraftItems,
	};
}
