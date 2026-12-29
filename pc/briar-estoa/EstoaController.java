package org.briarproject.briar.headless.estoa;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import io.javalin.http.Context;

import java.util.logging.Logger;

import javax.inject.Inject;
import javax.inject.Singleton;

/**
 * Rota do Estoa no briar-headless: POST /v1/estoa/call com {"m": função, "a": argumentos}.
 * A resposta é o JSON que a função devolve; erro vem como 400 com o motivo em texto.
 */
@Singleton
public final class EstoaController {

	private static final Logger LOG = Logger.getLogger(EstoaController.class.getName());

	private final EstoaEngine engine;
	private final ObjectMapper mapper;

	@Inject
	public EstoaController(EstoaEngine engine, ObjectMapper mapper) {
		this.engine = engine;
		this.mapper = mapper;
	}

	public Context call(Context ctx) {
		String m;
		JsonNode a;
		try {
			JsonNode body = mapper.readTree(ctx.body());
			m = body.path("m").asText("");
			a = body.path("a");
		} catch (Exception e) {
			ctx.status(400);
			return ctx.result("Pedido inválido");
		}
		try {
			Object r = engine.call(m, a);
			return ctx.json(r);
		} catch (Exception e) {
			String why = e.getMessage();
			// Erro interno do Briar: não manda detalhes para a tela nem para o registro
			if (why == null || why.length() > 200 || e.getClass().getName().startsWith("org.briarproject")) {
				LOG.info("Estoa: " + m + ": " + e.getClass().getSimpleName());
				why = "Não deu certo agora. Tente de novo.";
			}
			ctx.status(400);
			return ctx.result(why);
		}
	}
}
