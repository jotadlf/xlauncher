package com.atx.estoa.routing;

import java.io.File;
import java.util.Locale;

/**
 * Rotas sem internet no PC: o Estoa chama
 *   java -cp estoa-rotas.jar com.atx.estoa.routing.Cli <pedaços> <perfis> <car|foot|bike> latDe lonDe latPara lonPara
 * e lê um JSON na saída. Mesmo cálculo do Android (OfflineRouter, BRouter).
 */
public final class Cli {

	public static void main(String[] a) {
		if (a.length != 7) {
			out("{\"error\":\"Uso inválido\",\"code\":\"ERROR\"}");
			System.exit(2);
		}
		try {
			long t0 = System.currentTimeMillis();
			OfflineRouter.Result r = OfflineRouter.route(new File(a[0]), new File(a[1]), a[2],
					Double.parseDouble(a[3]), Double.parseDouble(a[4]), Double.parseDouble(a[5]), Double.parseDouble(a[6]),
					0, 60_000);
			StringBuilder b = new StringBuilder();
			b.append("{\"meters\":").append(r.meters).append(",\"seconds\":").append(r.seconds)
					.append(",\"ascend\":").append(r.ascend).append(",\"ms\":").append(System.currentTimeMillis() - t0)
					.append(",\"coords\":[");
			for (int i = 0; i < r.coords.length; i++) {
				if (i > 0) b.append(',');
				b.append(String.format(Locale.ROOT, "%.6f", r.coords[i]));
			}
			b.append("]}");
			out(b.toString());
		} catch (OfflineRouter.RouteException e) {
			out("{\"error\":" + q(e.getMessage()) + ",\"code\":" + q(e.code) + "}");
			System.exit(1);
		} catch (Throwable e) {
			out("{\"error\":\"Rota não encontrada\",\"code\":\"ERROR\"}");
			System.exit(1);
		}
	}

	private static void out(String s) {
		System.out.println(s);
		System.out.flush();
	}

	private static String q(String s) {
		StringBuilder b = new StringBuilder("\"");
		for (char c : (s == null ? "" : s).toCharArray()) {
			if (c == '"' || c == '\\') b.append('\\').append(c);
			else if (c < 0x20) b.append(' ');
			else b.append(c);
		}
		return b.append('"').toString();
	}
}
