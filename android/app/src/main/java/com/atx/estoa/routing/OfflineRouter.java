package com.atx.estoa.routing;

import btools.router.OsmNodeNamed;
import btools.router.OsmPathElement;
import btools.router.OsmTrack;
import btools.router.RoutingContext;
import btools.router.RoutingEngine;
import java.io.File;
import java.util.ArrayList;
import java.util.List;

/**
 * Rotas sem internet com o BRouter (MIT, github.com/abrensch/brouter).
 * Java puro, sem Android: roda igual no celular e no teste da JVM.
 *
 * segments: pasta com os arquivos .rd5 (pedaços de 5° x 5° do mapa de ruas).
 * profiles: pasta com lookups.dat e os perfis .brf (carro, bicicleta, a pé).
 */
public final class OfflineRouter {

    public static final class Result {
        /** lon, lat, lon, lat... (graus) */
        public double[] coords;
        public int meters;
        public int seconds;
        public int ascend;
    }

    public static final class RouteException extends Exception {
        public final String code;

        RouteException(String code, String msg) {
            super(msg);
            this.code = code;
        }
    }

    /** Perfil do Estoa → arquivo .brf do BRouter. */
    public static String profileFile(String profile) {
        if ("bike".equals(profile)) return "trekking.brf";
        if ("foot".equals(profile)) return "hiking-mountain.brf";
        return "car-vario.brf";
    }

    private static OsmNodeNamed point(String name, double lat, double lon) {
        OsmNodeNamed n = new OsmNodeNamed();
        n.name = name;
        n.ilon = 180000000 + (int) Math.round(lon * 1000000);
        n.ilat = 90000000 + (int) Math.round(lat * 1000000);
        return n;
    }

    /** Nome do pedaço de 5° x 5° que tem o ponto (ex.: W55_S20.rd5). */
    public static String segmentName(double lat, double lon) {
        int lonDeg = (int) Math.floor(lon / 5.0) * 5;
        int latDeg = (int) Math.floor(lat / 5.0) * 5;
        return (lonDeg < 0 ? "W" + (-lonDeg) : "E" + lonDeg) + "_" + (latDeg < 0 ? "S" + (-latDeg) : "N" + latDeg) + ".rd5";
    }

    private static boolean hasSegment(File segments, double lat, double lon) {
        File f = new File(segments, segmentName(lat, lon));
        return f.isFile() && f.length() > 0;
    }

    /**
     * Calcula a rota. memoryClassMb: memória do app (ActivityManager), para o
     * BRouter não estourar em celular fraco.
     */
    public static Result route(File segments, File profiles, String profile,
                               double fromLat, double fromLon, double toLat, double toLon,
                               int memoryClassMb, long timeoutMs) throws RouteException {
        if (!hasSegment(segments, fromLat, fromLon) || !hasSegment(segments, toLat, toLon))
            throw new RouteException("NO_DATA", "Baixe o pacote de rotas desta região em Baixar mapas.");
        File prof = new File(profiles, profileFile(profile));
        if (!prof.isFile()) throw new RouteException("NO_PROFILE", "Perfil de rota ausente: " + prof.getName());

        List<OsmNodeNamed> wps = new ArrayList<>();
        wps.add(point("from", fromLat, fromLon));
        wps.add(point("to", toLat, toLon));

        RoutingContext rc = new RoutingContext();
        rc.localFunction = prof.getAbsolutePath();
        if (memoryClassMb > 0) rc.memoryclass = memoryClassMb;

        RoutingEngine re = new RoutingEngine(null, null, segments, wps, rc);
        re.quite = true;
        re.doRun(timeoutMs);

        String err = re.getErrorMessage();
        OsmTrack t = re.getFoundTrack();
        if (err != null || t == null || t.nodes.size() < 2) {
            String m = err == null ? "" : err;
            if (m.contains("not found") || m.contains("no track found") || m.contains("operation killed"))
                throw new RouteException("NOT_FOUND", m.contains("killed")
                    ? "Demorou demais. Tente pontos mais perto."
                    : "Não achei caminho entre os pontos com este meio de transporte.");
            if (m.contains("not mapped") || m.contains("datafile"))
                throw new RouteException("NO_DATA", "Baixe o pacote de rotas desta região em Baixar mapas.");
            throw new RouteException("ERROR", m.isEmpty() ? "Rota não encontrada" : m);
        }

        Result r = new Result();
        r.coords = new double[t.nodes.size() * 2];
        int i = 0;
        for (OsmPathElement n : t.nodes) {
            r.coords[i++] = (n.getILon() - 180000000) / 1e6;
            r.coords[i++] = (n.getILat() - 90000000) / 1e6;
        }
        r.meters = t.distance;
        r.seconds = t.getTotalSeconds();
        r.ascend = t.ascend;
        return r;
    }
}
