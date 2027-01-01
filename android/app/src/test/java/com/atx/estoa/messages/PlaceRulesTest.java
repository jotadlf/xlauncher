package com.atx.estoa.messages;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.json.JSONObject;
import org.junit.Test;

/** Locais marcados compartilhados pelo Chat Seguro (0.2.4): o que chega é conferido. */
public class PlaceRulesTest {

    private static JSONObject casa() throws Exception {
        return new JSONObject().put("id", "abc1").put("name", "Casa da mãe").put("lat", -17.88).put("lon", -51.72).put("r", 250);
    }

    @Test
    public void idaEVolta() throws Exception {
        String t = PlaceRules.placeText(casa());
        JSONObject q = PlaceRules.parsePlace(t);
        assertNotNull(q);
        assertEquals("Casa da mãe", q.getString("name"));
        assertEquals(250, q.getInt("r"));
        assertTrue(EstoaRules.isControlText(t));
    }

    @Test
    public void recusaOQueNaoPresta() throws Exception {
        assertNull(PlaceRules.parsePlace(PlaceRules.placeText(casa().put("id", "../x"))));
        assertNull(PlaceRules.parsePlace(PlaceRules.placeText(casa().put("lat", 200))));
        assertNull(PlaceRules.parsePlace("oi"));
    }

    @Test
    public void apagarELimpar() throws Exception {
        JSONObject d = PlaceRules.parsePlace(PlaceRules.placeText(new JSONObject().put("id", "abc1").put("del", true)));
        assertNotNull(d);
        assertTrue(d.optBoolean("del"));
        JSONObject b = PlaceRules.parsePlace(PlaceRules.placeText(casa().put("r", 99999).put("name", "x\u202Ey")));
        assertNotNull(b);
        assertEquals(250, b.getInt("r"));
        assertFalse(b.getString("name").contains("\u202E"));
    }
}
