package com.atx.estoa.messages;

import java.util.regex.Pattern;

/**
 * Locais marcados compartilhados pelo Chat Seguro (0.2.4). Fica fora de
 * EstoaRules porque usa org.json, e EstoaRules roda também no laboratório de
 * ataque (Java puro, sem Android).
 */
final class PlaceRules {

	private PlaceRules() {}

	static final String PLACE_MARK = EstoaRules.PLACE_MARK;

	static boolean isPlaceText(String t) {
		return EstoaRules.isPlaceText(t);
	}

	private static String cleanName(String s) {
		return EstoaRules.cleanName(s);
	}

	private static final Pattern PLACE_ID = Pattern.compile("[A-Za-z0-9]{1,24}");

	/**
	 * Local recebido, conferido: {id, name, lat, lon, r, del}. null = inválido.
	 * Nome limpo (sem controles, até 40), raio de 50 a 1000 m, posição no mundo.
	 */
	static org.json.JSONObject parsePlace(String text) {
		if (!isPlaceText(text) || text.length() > 1000) return null;
		int nl = text.indexOf('\n');
		if (nl < 0) return null;
		try {
			org.json.JSONObject in = new org.json.JSONObject(text.substring(nl + 1));
			String id = in.optString("id");
			if (!PLACE_ID.matcher(id).matches()) return null;
			org.json.JSONObject o = new org.json.JSONObject();
			o.put("id", id);
			if (in.optBoolean("del")) {
				o.put("del", true);
				return o;
			}
			String name = cleanName(in.optString("name"));
			if (name.length() > 40) name = name.substring(0, 40);
			if (name.isEmpty()) name = "Local";
			double lat = in.optDouble("lat", Double.NaN), lon = in.optDouble("lon", Double.NaN), r = in.optDouble("r", 250);
			if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) return null;
			if (!(r >= 50 && r <= 1000)) r = 250;
			o.put("name", name);
			o.put("lat", lat);
			o.put("lon", lon);
			o.put("r", Math.round(r));
			return o;
		} catch (Exception e) {
			return null;
		}
	}

	/** Texto do local para mandar pelo Chat Seguro. */
	static String placeText(org.json.JSONObject p) {
		return PLACE_MARK + "\n" + p.toString();
	}}
