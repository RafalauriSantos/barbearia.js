import { useCallback, useEffect, useRef, useState } from "react";
import { loadPaymentMethods, loadProducts, loadServices } from "@/lib/store";
import { markStartupMetric, measureStartupMetric } from "@/lib/startupMetrics";

export function useBackgroundCatalog({ initialCache }: any) {
	const [services, setServices] = useState<any[]>(initialCache.services || []);
	const [products, setProducts] = useState<any[]>(initialCache.products || []);
	const [paymentMethods, setPaymentMethods] = useState<any[]>(
		initialCache.paymentMethods || [],
	);
	const [isLoadingCatalog, setIsLoadingCatalog] = useState(
		!(initialCache.services && initialCache.products),
	);
	const [isLoadingPaymentMethods, setIsLoadingPaymentMethods] = useState(
		!initialCache.paymentMethods,
	);
	const catalogRequestRef = useRef<Promise<any> | null>(null);
	const paymentMethodsRequestRef = useRef<Promise<any> | null>(null);
	const catalogLoadedRef = useRef(
		Boolean(initialCache.services && initialCache.products),
	);
	const paymentMethodsLoadedRef = useRef(Boolean(initialCache.paymentMethods));
	const mountedRef = useRef(true);

	useEffect(() => {
		return () => {
			mountedRef.current = false;
		};
	}, []);

	const ensureCatalogLoaded = useCallback(() => {
		if (catalogLoadedRef.current) return Promise.resolve();
		if (catalogRequestRef.current) return catalogRequestRef.current;

		markStartupMetric("background:catalog:start");
		setIsLoadingCatalog(true);
		catalogRequestRef.current = Promise.all([
			loadServices({ force: false }),
			loadProducts({ force: false }),
		])
			.then(([serviceList, productList]) => {
				if (mountedRef.current) {
					setServices(serviceList);
					setProducts(productList);
				}
				catalogLoadedRef.current = true;
				markStartupMetric("background:catalog:end", {
					status: "success",
				});
				measureStartupMetric(
					"background:catalog",
					"background:catalog:start",
					"background:catalog:end",
					{ status: "success" },
				);
			})
			.catch(() => {
				if (
					mountedRef.current &&
					!(initialCache.services && initialCache.products)
				) {
					setServices([]);
					setProducts([]);
				}
				markStartupMetric("background:catalog:end", {
					status: "error",
				});
				measureStartupMetric(
					"background:catalog",
					"background:catalog:start",
					"background:catalog:end",
					{ status: "error" },
				);
			})
			.finally(() => {
				catalogRequestRef.current = null;
				if (mountedRef.current) {
					setIsLoadingCatalog(false);
				}
			});

		return catalogRequestRef.current;
	}, [initialCache.products, initialCache.services]);

	const ensurePaymentMethodsLoaded = useCallback(() => {
		if (paymentMethodsLoadedRef.current) return Promise.resolve();
		if (paymentMethodsRequestRef.current) return paymentMethodsRequestRef.current;

		markStartupMetric("background:payment-methods:start");
		setIsLoadingPaymentMethods(true);
		paymentMethodsRequestRef.current = loadPaymentMethods({ force: false })
			.then((list) => {
				if (mountedRef.current) setPaymentMethods(list);
				paymentMethodsLoadedRef.current = true;
				markStartupMetric("background:payment-methods:end", {
					status: "success",
				});
				measureStartupMetric(
					"background:payment-methods",
					"background:payment-methods:start",
					"background:payment-methods:end",
					{ status: "success" },
				);
			})
			.catch(() => {
				if (mountedRef.current && !initialCache.paymentMethods) {
					setPaymentMethods([]);
				}
				markStartupMetric("background:payment-methods:end", {
					status: "error",
				});
				measureStartupMetric(
					"background:payment-methods",
					"background:payment-methods:start",
					"background:payment-methods:end",
					{ status: "error" },
				);
			})
			.finally(() => {
				paymentMethodsRequestRef.current = null;
				if (mountedRef.current) setIsLoadingPaymentMethods(false);
			});

		return paymentMethodsRequestRef.current;
	}, [initialCache.paymentMethods]);

	return {
		services,
		products,
		paymentMethods,
		isLoadingCatalog,
		isLoadingPaymentMethods,
		ensureCatalogLoaded,
		ensurePaymentMethodsLoaded,
	};
}
