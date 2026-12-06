"""Pruebas de las reglas de decisión del orquestador (no llaman a Cursor, ChatGPT ni Claude).

Correr:  python -m unittest discover -s fabrica -p "test_*.py"
"""
import json
import shutil
import subprocess
import sys
import time
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import correr as c  # noqa: E402


def hallazgo(id_, sev="P1"):
    return {"id": id_, "severidad": sev, "archivo": "a.ts", "linea": 1, "problema": "x", "instruccion": "y", "prueba": "z"}


class Escalamiento(unittest.TestCase):
    def test_sin_motivos(self):
        rev = {"duda": False, "hallazgos": [hallazgo("H1", "P2")], "desacuerdo_con_cursor": False}
        self.assertEqual(c.motivos_escalamiento(rev, False, 0, 2), [])

    def test_cada_motivo(self):
        rev = {"duda": True, "preguntas_para_claude": ["¿El saldo heredado cuenta como inicial?"],
               "hallazgos": [hallazgo("H1", "P0")], "desacuerdo_con_cursor": True}
        motivos = c.motivos_escalamiento({**rev, "veredicto": "aprobar"}, True, 2, 2)
        self.assertEqual(len(motivos), 5)

    def test_critica_escala_solo_al_aprobar(self):
        rev = {"veredicto": "cambios", "preguntas_para_claude": [], "hallazgos": [hallazgo("H1", "P1")],
               "desacuerdo_con_cursor": False}
        self.assertEqual(c.motivos_escalamiento(rev, True, 0, 2), [])
        rev["veredicto"] = "aprobar"
        rev["hallazgos"] = []
        self.assertEqual(len(c.motivos_escalamiento(rev, True, 0, 2)), 1)
        self.assertEqual(c.motivos_escalamiento(rev, False, 0, 2), [])

    def test_duda_sin_pregunta_no_escala(self):
        rev = {"duda": True, "preguntas_para_claude": [], "hallazgos": [], "desacuerdo_con_cursor": False}
        self.assertEqual(c.motivos_escalamiento(rev, False, 0, 2), [])
        rev["preguntas_para_claude"] = ["   "]
        self.assertEqual(c.motivos_escalamiento(rev, False, 0, 2), [])

    def test_pregunta_concreta_escala(self):
        rev = {"duda": True, "preguntas_para_claude": ["¿Se agrupa por RFC o por cuenta?"], "hallazgos": [],
               "desacuerdo_con_cursor": False}
        self.assertEqual(c.motivos_escalamiento(rev, False, 0, 2), ["el revisor tiene 1 pregunta(s) para Claude"])

    def test_pruebas_en_rojo_un_ciclo_no_escala(self):
        rev = {"duda": False, "hallazgos": [], "desacuerdo_con_cursor": False}
        self.assertEqual(c.motivos_escalamiento(rev, False, 1, 2), [])


class Consenso(unittest.TestCase):
    def test_claude_de_acuerdo_incluye_y_respeta_matiz(self):
        rev = {"veredicto": "cambios", "hallazgos": [hallazgo("H1"), hallazgo("H2", "P2")]}
        claude = {"veredicto": "cambios", "hallazgos_nuevos": [], "por_hallazgo": [
            {"id": "H1", "postura": "de_acuerdo", "razon": "", "instruccion": None},
            {"id": "H2", "postura": "matiz", "razon": "", "instruccion": "otra forma"}]}
        d = c.resolver_consenso(rev, claude)
        self.assertEqual([h["id"] for h in d["incluidos"]], ["H1", "H2"])
        self.assertEqual(d["incluidos"][1]["instruccion"], "otra forma")
        self.assertEqual(d["veredicto"], "cambios")

    def test_chatgpt_acepta_objecion_retira(self):
        rev = {"veredicto": "cambios", "hallazgos": [hallazgo("H1")]}
        claude = {"veredicto": "aprobar", "hallazgos_nuevos": [], "por_hallazgo": [
            {"id": "H1", "postura": "desacuerdo", "razon": "no aplica", "instruccion": None}]}
        resp = {"veredicto": "aprobar", "respuestas": [{"id": "H1", "postura": "acepta", "razon": "ok"}]}
        d = c.resolver_consenso(rev, claude, resp)
        self.assertEqual(d["incluidos"], [])
        self.assertEqual(d["veredicto"], "aprobar")

    def test_disputa_p1_gana_conservador(self):
        rev = {"veredicto": "cambios", "hallazgos": [hallazgo("H1", "P1")]}
        claude = {"veredicto": "aprobar", "hallazgos_nuevos": [], "por_hallazgo": [
            {"id": "H1", "postura": "desacuerdo", "razon": "no", "instruccion": None}]}
        resp = {"veredicto": "cambios", "respuestas": [{"id": "H1", "postura": "sostiene", "razon": "sí"}]}
        d = c.resolver_consenso(rev, claude, resp)
        self.assertEqual(d["incluidos"][0]["desempate"], "conservador")
        self.assertEqual(d["veredicto"], "cambios")
        self.assertEqual(len(d["disputas"]), 1)

    def test_disputa_p3_se_descarta_y_se_anota(self):
        rev = {"veredicto": "aprobar", "hallazgos": [hallazgo("H1", "P3")]}
        claude = {"veredicto": "aprobar", "hallazgos_nuevos": [], "por_hallazgo": [
            {"id": "H1", "postura": "desacuerdo", "razon": "estilo", "instruccion": None}]}
        resp = {"veredicto": "aprobar", "respuestas": [{"id": "H1", "postura": "sostiene", "razon": "me gusta"}]}
        d = c.resolver_consenso(rev, claude, resp)
        self.assertEqual(d["incluidos"], [])
        self.assertEqual(d["disputas"][0]["resultado"], "se descarta")
        self.assertEqual(d["veredicto"], "aprobar")

    def test_hallazgo_nuevo_de_claude_rechazado_p0_se_incluye(self):
        rev = {"veredicto": "aprobar", "hallazgos": []}
        claude = {"veredicto": "cambios", "por_hallazgo": [], "hallazgos_nuevos": [hallazgo("C1", "P0")]}
        resp = {"veredicto": "aprobar", "respuestas": [{"id": "C1", "postura": "rechaza", "razon": "no veo"}]}
        d = c.resolver_consenso(rev, claude, resp)
        self.assertEqual(d["incluidos"][0]["id"], "C1")
        self.assertEqual(d["veredicto"], "cambios")

    def test_no_aprueba_si_uno_no_aprueba(self):
        rev = {"veredicto": "aprobar", "hallazgos": []}
        claude = {"veredicto": "cambios", "por_hallazgo": [], "hallazgos_nuevos": []}
        self.assertEqual(c.resolver_consenso(rev, claude)["veredicto"], "cambios")


class PruebasMandan(unittest.TestCase):
    def test_pruebas_en_rojo_nunca_aprueban(self):
        d = c.decision_sin_escalar({"veredicto": "aprobar", "hallazgos": []})
        self.assertEqual(d["veredicto"], "aprobar")
        d2 = c.aplicar_pruebas(d, False, "F-01")
        self.assertEqual(d2["veredicto"], "cambios")
        self.assertEqual(d2["incluidos"][0]["id"], "PRUEBAS")

    def test_sin_escalar_con_p1_no_aprueba(self):
        d = c.decision_sin_escalar({"veredicto": "aprobar", "hallazgos": [hallazgo("H1", "P1")]})
        self.assertEqual(d["veredicto"], "cambios")


class Entorno(unittest.TestCase):
    def test_solo_cuenta_con_pruebas_en_rojo(self):
        self.assertTrue(c.es_falla_de_entorno({"falla_de_entorno": True}, pruebas_ok=False))
        self.assertFalse(c.es_falla_de_entorno({"falla_de_entorno": True}, pruebas_ok=True))
        self.assertFalse(c.es_falla_de_entorno({"falla_de_entorno": False}, pruebas_ok=False))
        self.assertFalse(c.es_falla_de_entorno({}, pruebas_ok=False))

    def test_usuario_de_conexion(self):
        self.assertEqual(c.usuario_de_conexion(
            "postgresql://lector_app.abcdef:s3cr%40to@aws-0-us-east-1.pooler.supabase.com:6543/postgres"), "lector_app")
        self.assertEqual(c.usuario_de_conexion("postgres://lector_app:x@db.abcdef.supabase.co:5432/postgres"),
                         "lector_app")
        self.assertEqual(c.usuario_de_conexion(
            "postgresql://auditor_lector.abcdef:x@aws-0-us-east-1.pooler.supabase.com:6543/postgres"), "auditor_lector")
        self.assertEqual(c.usuario_de_conexion(""), "")

    def test_modelo_listado_con_caracteres_invisibles(self):
        # Así viene la lista real de `agent --list-models` (con espacios de ancho cero al final del nombre).
        salida = "grok-4.7-high - Grok 4.7  High\ngrok-4.7-high-fast - Grok 4.7  High Fast\u200b\u200b\n" \
                 "grok-4.7-xhigh-fast - Grok 4.7  Extra High Fast\u200b\u200b\n"
        self.assertTrue(c.modelo_listado("grok-4.7-high-fast", salida))
        self.assertTrue(c.modelo_listado("grok-4.7-xhigh-fast", salida))
        self.assertFalse(c.modelo_listado("grok-4.7-medium-fast", salida))

    def test_modelo_de_opencode_con_proveedor(self):
        self.assertTrue(c.modelo_listado("opencode/deepseek-v4.1-flash-free", "opencode/deepseek-v4.1-flash-free\n"))
        # `opencode models opencode` puede listar solo el nombre, sin el proveedor
        self.assertTrue(c.modelo_listado("opencode/deepseek-v4.1-flash-free", "deepseek-v4.1-flash-free\n"))
        self.assertFalse(c.modelo_listado("opencode/deepseek-v4.1-flash-free", "opencode/deepseek-v4.1-flash\n"))

    def test_permisos_de_opencode_sin_ask(self):
        """En una corrida sin nadie enfrente, "ask" se quedaría esperando: todo es allow o deny."""
        permisos = json.loads((c.RAIZ / "opencode.json").read_text(encoding="utf-8"))["permission"]

        def acciones(valor):
            return [valor] if isinstance(valor, str) else [a for v in valor.values() for a in acciones(v)]

        self.assertNotIn("ask", acciones(permisos))
        for regla in ("git push*", "git checkout*", "git merge*", "gh *"):
            self.assertEqual(permisos["bash"][regla], "deny")
        self.assertEqual(permisos["read"]["*.env"], "deny")

    def test_modelo_listado_exacto(self):
        salida = "Available models\n\ngrok-4.7 - Grok 4.7\ngrok-4.7-xhigh - Grok 4.7 Extra High (current)\n"
        self.assertTrue(c.modelo_listado("grok-4.7-xhigh", salida))
        self.assertTrue(c.modelo_listado("grok-4.7", salida))
        self.assertFalse(c.modelo_listado("grok-4.7-xhigh", "grok-4.7 - Grok 4.7\n"))
        self.assertFalse(c.modelo_listado("grok-4", salida))


class ProcesosQueNoCuelgan(unittest.TestCase):
    """correr() no debe quedarse esperando para siempre (lo que pasó con T-01 la noche del 21-nov)."""
    PY = sys.executable
    NIETO = "import subprocess, sys; subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(120)'])"

    def setUp(self):
        self._sondeo = c.SONDEO_S
        c.SONDEO_S = 0.2

    def tearDown(self):
        c.SONDEO_S = self._sondeo

    def test_nieto_vivo_no_bloquea(self):
        inicio = time.monotonic()
        r = c.correr([self.PY, "-c", self.NIETO + "; print('hola')"], timeout_min=1)
        self.assertEqual(r.returncode, 0)
        self.assertIn("hola", r.stdout)
        self.assertLess(time.monotonic() - inicio, 20)

    def test_tiempo_agotado_detiene_el_arbol(self):
        inicio = time.monotonic()
        r = c.correr([self.PY, "-c", self.NIETO + "; import time; time.sleep(120)"], timeout_min=0.05)
        self.assertEqual(r.returncode, 124)
        self.assertIn("Se agotó el tiempo", r.stderr)
        self.assertLess(time.monotonic() - inicio, 30)

    def test_listo_detiene_y_regresa_cero(self):
        r = c.correr([self.PY, "-c", "import time; time.sleep(120)"], timeout_min=1, listo=lambda: True)
        self.assertEqual(r.returncode, 0)

    def test_entrada_por_stdin(self):
        r = c.correr([self.PY, "-c", "import sys; print(sys.stdin.read().upper())"], entrada="abc", timeout_min=1)
        self.assertEqual(r.stdout.strip(), "ABC")


class Respaldo(unittest.TestCase):
    def test_lee_structured_output(self):
        sobre = json.dumps({"status": "SUCCESS", "response": "texto", "structured_output": {"veredicto": "aprobar"}})
        self.assertEqual(c.leer_respuesta_agy(sobre), {"veredicto": "aprobar"})

    def test_lee_json_dentro_de_response(self):
        sobre = json.dumps({"status": "SUCCESS", "response": "Listo:\n{\"veredicto\": \"cambios\"}"})
        self.assertEqual(c.leer_respuesta_agy(sobre), {"veredicto": "cambios"})

    def test_status_distinto_de_success_falla(self):
        with self.assertRaises(ValueError):
            c.leer_respuesta_agy(json.dumps({"status": "ERROR", "response": "{}"}))

    def test_detecta_limite_de_uso(self):
        self.assertTrue(c.es_limite_de_uso("ERROR: You've hit your usage limit. Try again at 1:30 PM."))
        self.assertTrue(c.es_limite_de_uso("429 Too Many Requests"))
        self.assertFalse(c.es_limite_de_uso("La respuesta no trae un objeto JSON."))


class Utilidades(unittest.TestCase):
    def test_extraer_json_con_prosa(self):
        self.assertEqual(c.extraer_json('Aquí va:\n```json\n{"a": 1}\n```'), {"a": 1})

    def test_validar_severidad(self):
        with self.assertRaises(ValueError):
            c.validar({"veredicto": "x", "duda": False, "hallazgos": [hallazgo("H1", "P9")]}, ("veredicto",))

    def test_esquemas_son_json_estricto(self):
        for archivo in (c.FABRICA / "esquemas").glob("*.json"):
            esquema = json.loads(archivo.read_text(encoding="utf-8"))
            self._revisar_estricto(esquema, archivo.name)

    def _revisar_estricto(self, nodo, nombre):
        if isinstance(nodo, dict):
            if nodo.get("type") == "object":
                self.assertFalse(nodo.get("additionalProperties", True), nombre)
                self.assertEqual(set(nodo["required"]), set(nodo["properties"]), nombre)
            for valor in nodo.values():
                self._revisar_estricto(valor, nombre)
        elif isinstance(nodo, list):
            for valor in nodo:
                self._revisar_estricto(valor, nombre)

    def test_config_y_tareas(self):
        cfg = c.cargar_config()
        orden = [l.strip() for l in (c.RAIZ / cfg["fila"]["archivo_orden"]).read_text(encoding="utf-8").splitlines()
                 if l.strip() and not l.startswith("#")]
        self.assertGreater(len(orden), 0)
        self.assertEqual(len(orden), len(set(orden)), "una tarea repetida en orden.txt")
        for tarea_id in orden:
            self.assertTrue((c.FABRICA / "tareas" / f"{tarea_id}.md").exists(), tarea_id)
        for critica in cfg["escalamiento"]["tareas_criticas"]:
            self.assertIn(critica, orden)

    def test_identidad_de_este_repo(self):
        cfg = c.cargar_config()
        self.assertEqual(cfg["repo"]["cuenta_gh"], "daardavid")
        self.assertTrue(cfg["repo"]["correo_contiene"])


class Identidad(unittest.TestCase):
    def test_cuenta_y_correo_correctos(self):
        self.assertEqual(c.identidad_correcta("daardavid", "93949861+daardavid@users.noreply.github.com",
                                              "daardavid", "daardavid"), (True, True))

    def test_cuenta_de_otro_repo(self):
        self.assertEqual(c.identidad_correcta("davidabreu-homie", "x+daardavid@users.noreply.github.com",
                                              "daardavid", "daardavid"), (False, True))

    def test_correo_personal_en_repo_de_trabajo(self):
        # El caso que hizo aparecer a daardavid como contributor en accounting_visualization.
        self.assertEqual(c.identidad_correcta("davidabreu-homie", "davidabreu1110@gmail.com",
                                              "davidabreu-homie", "davidabreu-homie"), (True, False))

    def test_sin_configurar_no_exige(self):
        self.assertEqual(c.identidad_correcta("", "", "", ""), (True, True))

    def test_mayusculas_no_importan(self):
        self.assertEqual(c.identidad_correcta("DaarDavid", "X+DAARDAVID@users.noreply.github.com",
                                              "daardavid", "daardavid"), (True, True))


class SoloDudasClaras(unittest.TestCase):
    """RANCHO: Claude entra solo cuando el revisor trae preguntas concretas."""

    def test_p0_critica_rojos_y_desacuerdo_no_escalan(self):
        rev = {"veredicto": "aprobar", "hallazgos": [hallazgo("H1", "P0")], "desacuerdo_con_cursor": True,
               "preguntas_para_claude": []}
        self.assertEqual(c.motivos_escalamiento(rev, True, 5, 2, ("preguntas",)), [])

    def test_pregunta_concreta_escala(self):
        rev = {"veredicto": "cambios", "hallazgos": [], "preguntas_para_claude": ["¿«a la parte» va en tenencia?"]}
        self.assertEqual(len(c.motivos_escalamiento(rev, False, 0, 2, ("preguntas",))), 1)

    def test_config_de_rancho(self):
        cfg = c.cargar_config()
        # 29-nov: Opus entra por una pregunta concreta (duda o arquitectura) o por un P0.
        self.assertEqual(cfg["escalamiento"]["motivos"], ["preguntas", "p0"])
        # 5-dic: Gemini 4 Neon medium revisa primero y Sonnet respalda. ChatGPT sale de la cadena.
        self.assertEqual(c.cadena_revisores(cfg, c.date(2026, 11, 30)), ["antigravity", "sonnet"])
        self.assertEqual(c.cadena_revisores(cfg, c.date(2026, 12, 1)), ["antigravity", "sonnet"])
        # 5-dic: Cursor respalda a OpenCode (haiku queda fuera de la cadena).
        self.assertEqual([k for k, _ in c.cadena_ejecutores(cfg)], ["opencode", "cursor"])
        self.assertEqual(cfg["ejecutor"]["opencode"]["modelo"], "opencode/deepseek-v4.1-flash-free")
        for _, conf in c.cadena_ejecutores(cfg):
            for critica in (False, True):
                modelo, cmd = c.comando_ejecutor(conf, critica)
                self.assertNotRegex(" ".join([modelo, *cmd]).lower(), r"grok|xhigh|fast")


class OrdenDeRevisores(unittest.TestCase):
    BASE = {"sonnet": {"comando": ["claude"]}, "respaldo": {"modelos": ["m"]}, "chatgpt": {"activo": True}}

    def test_cadena_en_orden(self):
        cfg = {**self.BASE, "revisor": {"cadena": ["chatgpt", "sonnet", "antigravity"]}}
        self.assertEqual(c.cadena_revisores(cfg), ["chatgpt", "sonnet", "antigravity"])

    def test_chatgpt_apagado_sale_de_la_cadena(self):
        cfg = {**self.BASE, "chatgpt": {"activo": False}, "revisor": {"cadena": ["chatgpt", "sonnet"]}}
        self.assertEqual(c.cadena_revisores(cfg), ["sonnet"])

    def test_chatgpt_sale_despues_de_hasta(self):
        cfg = {**self.BASE, "chatgpt": {"activo": True, "hasta": "2026-11-30"}, "revisor": {"cadena": ["chatgpt", "sonnet"]}}
        self.assertEqual(c.cadena_revisores(cfg, c.date(2026, 11, 30)), ["chatgpt", "sonnet"])
        self.assertEqual(c.cadena_revisores(cfg, c.date(2026, 12, 1)), ["sonnet"])

    def test_antigravity_sin_modelos_sale(self):
        cfg = {**self.BASE, "respaldo": {"modelos": []}, "revisor": {"cadena": ["sonnet", "antigravity"]}}
        self.assertEqual(c.cadena_revisores(cfg), ["sonnet"])

    def test_revisor_desconocido_falla(self):
        with self.assertRaises(ValueError):
            c.cadena_revisores({**self.BASE, "revisor": {"cadena": ["gemini"]}})

    def test_sin_cadena_usa_primero_de_antes(self):
        self.assertEqual(c.cadena_revisores({**self.BASE, "revisor": {"primero": "respaldo"}}), ["antigravity", "chatgpt"])
        self.assertEqual(c.cadena_revisores({**self.BASE}), ["chatgpt", "antigravity"])


class LimitesYAcceso(unittest.TestCase):
    def test_limite_de_uso(self):
        for texto in ("ERROR: You've hit your usage limit. Upgrade to Pro", "Claude usage limit reached",
                      "RESOURCE_EXHAUSTED (code 429): Individual quota reached", "try again at 1:26 PM"):
            self.assertTrue(c.no_reintentar(texto), texto)

    def test_sin_suscripcion(self):
        for texto in ("401 Unauthorized", "Your subscription has ended", "Not logged in. Please run codex login",
                      "Payment required"):
            self.assertTrue(c.no_reintentar(texto), texto)

    def test_error_comun_si_se_reintenta(self):
        self.assertFalse(c.no_reintentar("connection reset by peer"))


class Ejecutores(unittest.TestCase):
    def test_cadena_y_tablas(self):
        cfg = {"ejecutor": {"cadena": ["a", "b"], "a": {"modelo": "m1", "comando": ["x"]}, "b": {"modelo": "m2", "comando": ["y"]}}}
        self.assertEqual([k for k, _ in c.cadena_ejecutores(cfg)], ["a", "b"])

    def test_cadena_con_nombre_sin_tabla_falla(self):
        with self.assertRaises(ValueError):
            c.cadena_ejecutores({"ejecutor": {"cadena": ["a"]}})

    def test_sin_ejecutor_usa_cursor(self):
        cfg = {"cursor": {"modelo": "m", "comando": ["agent"]}}
        self.assertEqual(c.cadena_ejecutores(cfg)[0][0], "cursor")

    def test_modelo_critica_y_esfuerzo(self):
        conf = {"modelo": "m", "modelo_critica": "mc", "esfuerzo": "medium", "esfuerzo_critica": "high",
                "comando": ["t", "--model", "{modelo}", "--effort", "{esfuerzo}"]}
        self.assertEqual(c.comando_ejecutor(conf, False), ("m", ["t", "--model", "m", "--effort", "medium"]))
        self.assertEqual(c.comando_ejecutor(conf, True), ("mc", ["t", "--model", "mc", "--effort", "high"]))

    def test_no_xhigh_ni_fast(self):
        for conf in ({"modelo": "grok-4.7-xhigh-fast", "comando": ["t"]},
                     {"modelo": "m", "esfuerzo": "xhigh", "comando": ["t"]}):
            with self.assertRaises(ValueError):
                c.comando_ejecutor(conf, False)


class EsquemaYRespuestas(unittest.TestCase):
    ESQUEMA = json.loads((c.FABRICA / "esquemas" / "revision.json").read_text(encoding="utf-8"))
    VALIDA = {"veredicto": "aprobar", "duda": False, "preguntas_para_claude": [], "desacuerdo_con_cursor": False,
              "falla_de_entorno": False, "hallazgos": [hallazgo("H1", "P2")], "resumen": "bien"}

    def test_revision_valida(self):
        self.assertEqual(c.validar_esquema(self.VALIDA, self.ESQUEMA), [])

    def test_errores_que_detecta(self):
        mala = {**self.VALIDA, "veredicto": "quizas", "extra": 1}
        del mala["resumen"]
        mala["hallazgos"] = [{**hallazgo("H1"), "severidad": "P9", "linea": "uno"}]
        errores = " | ".join(c.validar_esquema(mala, self.ESQUEMA))
        for pedazo in ("quizas", "sobra «extra»", "falta «resumen»", "P9", "linea"):
            self.assertIn(pedazo, errores)

    def test_linea_null_vale(self):
        buena = {**self.VALIDA, "hallazgos": [{**hallazgo("H1"), "linea": None}]}
        self.assertEqual(c.validar_esquema(buena, self.ESQUEMA), [])

    def test_sobre_de_claude(self):
        sobre = json.dumps({"type": "result", "is_error": False, "result": "```json\n" + json.dumps(self.VALIDA) + "\n```"})
        self.assertEqual(c.leer_respuesta_claude(sobre), self.VALIDA)
        self.assertEqual(c.leer_respuesta_claude(json.dumps({"result": "", "structured_output": self.VALIDA})), self.VALIDA)

    def test_sobre_de_claude_con_error(self):
        with self.assertRaises(ValueError):
            c.leer_respuesta_claude(json.dumps({"is_error": True, "result": "Claude usage limit reached"}))


class AyudaDeLosCLI(unittest.TestCase):
    def test_comando_de_ayuda(self):
        self.assertEqual(c.comando_de_ayuda(["opencode", "run", "--model", "{modelo}"]), ["opencode", "run", "--help"])
        self.assertEqual(c.comando_de_ayuda(["claude", "-p", "--model", "{modelo}"]), ["claude", "--help"])

    def test_flags_que_faltan(self):
        ayuda = "  -m, --model <m>   modelo\n  --format  formato\n  --dangerously-skip-permissions\n"
        cmd = ["opencode", "run", "--model", "x", "--dangerously-skip-permissions", "--variant", "high"]
        self.assertEqual(c.flags_fuera_de_ayuda(cmd, ayuda), ["--variant"])
        # --form no cuenta como presente solo porque exista --format
        self.assertEqual(c.flags_fuera_de_ayuda(["t", "--form"], ayuda), ["--form"])


class CadenasEnMarcha(unittest.TestCase):
    """La fábrica pasa al siguiente ejecutor o revisor sin reintentar cuando hay límite de uso."""

    def setUp(self):
        self.dir = c.TRABAJO / "_test_cadenas"
        if self.dir.exists():
            shutil.rmtree(self.dir)
        cfg = c.cargar_config()
        self.fab = c.Fabrica(cfg)
        self.tarea = c.Tarea("_test_cadenas", "prueba", False, "fabrica/")
        self.llamadas = []

    def tearDown(self):
        if self.dir.exists():
            shutil.rmtree(self.dir)

    def git_falso(self, *args, check=True):
        return "abc123" if args[:1] == ("rev-parse",) else ""

    def test_revisor_con_limite_pasa_a_sonnet_sin_reintentar(self):
        valida = EsquemaYRespuestas.VALIDA

        def falso(cmd, **kwargs):
            self.llamadas.append(cmd[0])
            if cmd[0] == "codex":
                return subprocess.CompletedProcess(cmd, 1, "", "ERROR: You've hit your usage limit. try again at 5:48 PM")
            self.assertEqual(cmd[0], "claude")
            self.assertIn("plan", cmd)
            self.assertIn('"veredicto"', kwargs["entrada"])  # el esquema va al final del prompt
            return subprocess.CompletedProcess(cmd, 0, json.dumps({"result": json.dumps(valida), "is_error": False}), "")

        with patch.object(c, "correr", falso), patch.object(c, "git", self.git_falso), \
                patch.object(c, "cadena_revisores", lambda cfg, hoy=None: ["chatgpt", "sonnet", "antigravity"]):
            datos = self.fab.pedir_chatgpt(self.tarea, "chatgpt_revisar.md", "revision.json", "revision_chatgpt_c1",
                                           pruebas_estado="en verde", ciclo="1", regla_cierre="")
        self.assertEqual(datos, valida)
        self.assertEqual(self.llamadas, ["codex", "claude"])  # codex una sola vez: no se reintenta
        self.assertEqual(self.fab.ultimo_revisor, "Claude Sonnet")

    def test_sonnet_con_json_malo_se_reintenta_una_vez(self):
        valida = EsquemaYRespuestas.VALIDA
        respuestas = [json.dumps({"result": "{\"veredicto\": \"aprobar\"}"}), json.dumps({"result": json.dumps(valida)})]

        def falso(cmd, **kwargs):
            self.llamadas.append(kwargs["entrada"])
            return subprocess.CompletedProcess(cmd, 0, respuestas.pop(0), "")

        with patch.object(c, "correr", falso), patch.object(c, "git", self.git_falso), \
                patch.object(c, "cadena_revisores", lambda cfg, hoy=None: ["sonnet"]):
            datos = self.fab.pedir_chatgpt(self.tarea, "chatgpt_revisar.md", "revision.json", "revision_chatgpt_c1",
                                           pruebas_estado="en verde", ciclo="1", regla_cierre="")
        self.assertEqual(datos, valida)
        self.assertIn("no cumplía el esquema", self.llamadas[1])

    def test_ejecutor_sin_cupo_pasa_al_siguiente(self):
        nota = self.dir / "nota_cursor.md"

        def falso(cmd, **kwargs):
            self.llamadas.append(cmd[0])
            if cmd[0] == "opencode":
                return subprocess.CompletedProcess(cmd, 1, "", "Error: rate limit exceeded for free model")
            self.assertEqual(cmd[:2], ["agent", "-p"])
            nota.write_text("hecho", encoding="utf-8")
            return subprocess.CompletedProcess(cmd, 0, "listo", "")

        with patch.object(c, "correr", falso), patch.object(c, "git", self.git_falso):
            self.dir.mkdir(parents=True, exist_ok=True)
            self.assertTrue(self.fab.correr_cursor(self.tarea, "Haz algo.", 1))
        self.assertEqual(self.llamadas, ["opencode", "agent"])
        self.assertIn("Cursor", self.fab.ultimo_ejecutor)

    def test_ejecutor_que_no_existe_pasa_al_siguiente(self):
        nota = self.dir / "nota_cursor.md"

        def falso(cmd, **kwargs):
            if cmd[0] == "opencode":
                raise FileNotFoundError("No encuentro 'opencode' en el PATH.")
            nota.write_text("hecho", encoding="utf-8")
            return subprocess.CompletedProcess(cmd, 0, "", "")

        with patch.object(c, "correr", falso), patch.object(c, "git", self.git_falso):
            self.dir.mkdir(parents=True, exist_ok=True)
            self.assertTrue(self.fab.correr_cursor(self.tarea, "Haz algo.", 1))

    def test_ninguno_puede(self):
        def falso(cmd, **kwargs):
            return subprocess.CompletedProcess(cmd, 1, "", "usage limit reached")

        with patch.object(c, "correr", falso), patch.object(c, "git", self.git_falso):
            self.dir.mkdir(parents=True, exist_ok=True)
            self.assertFalse(self.fab.correr_cursor(self.tarea, "Haz algo.", 1))


class ArrancaDesdeMain(unittest.TestCase):
    def test_se_niega_fuera_de_main(self):
        def git_falso(*args, check=True):
            return "fabrica/R-46" if args == ("rev-parse", "--abbrev-ref", "HEAD") else ""

        with patch.object(c, "git", git_falso), patch.object(c.Fabrica, "revisar_identidad", lambda self: True), \
                patch.object(c.Fabrica, "correr_hito", lambda self: self.fail_si_corre()), \
                patch.object(sys, "argv", ["correr.py", "--hito"]):
            self.assertEqual(c.main(), 1)

    def test_regresa_a_main_al_detenerse(self):
        estado = {"rama": "main", "checkouts": []}

        def git_falso(*args, check=True):
            if args == ("rev-parse", "--abbrev-ref", "HEAD"):
                return estado["rama"]
            if args[:1] == ("checkout",):
                estado["checkouts"].append(args[1])
                estado["rama"] = args[1]
            return ""

        def hito(_self):
            estado["rama"] = "fabrica/R-46"  # se detiene a media tarea
            raise c.RevisorNoDisponible("sin revisores")

        with patch.object(c, "git", git_falso), patch.object(c.Fabrica, "revisar_identidad", lambda self: True), \
                patch.object(c.Fabrica, "correr_hito", hito), patch.object(sys, "argv", ["correr.py", "--hito"]):
            with self.assertRaises(c.RevisorNoDisponible):
                c.main()
        self.assertEqual(estado["checkouts"], ["main"])


SALIDA_VERDE = (
    "validate              pass      2m1s    https://github.com/daardavid/rancho/actions/runs/7/job/1\n"
    "Reglas de la fábrica  pass      8s      https://github.com/daardavid/rancho/actions/runs/7/job/2\n"
)
SALIDA_ROJA = (
    "validate              fail      1m23s   https://github.com/daardavid/rancho/actions/runs/42/job/7\n"
    "Reglas de la fábrica  pass      12s     https://github.com/daardavid/rancho/actions/runs/42/job/8\n"
)
SALIDA_ROJA_TAB = "validate\tfail\t1m23s\thttps://github.com/daardavid/rancho/actions/runs/42/job/7\n"
SIN_CHECKS = "no checks reported on the 'fabrica/R-16' branch\n"


class DecisionCI(unittest.TestCase):
    def test_verde(self):
        self.assertEqual(c.clasificar_ci(0, SALIDA_VERDE), "verde")
        self.assertEqual(c.accion_tras_ci("verde"), "merge")

    def test_rojo(self):
        self.assertEqual(c.clasificar_ci(1, SALIDA_ROJA), "rojo")
        self.assertEqual(c.clasificar_ci(1, SALIDA_ROJA_TAB), "rojo")
        self.assertEqual(c.ids_de_runs_fallidos(SALIDA_ROJA), ["42"])
        self.assertEqual(c.accion_tras_ci("rojo"), "otro_ciclo")

    def test_sin_checks(self):
        self.assertEqual(c.clasificar_ci(1, SIN_CHECKS), "sin_checks")
        self.assertEqual(c.accion_tras_ci("sin_checks"), "detener")
        texto = c.mensaje_detencion_ci("R-16", "3", "sin_checks", 30)
        self.assertIn("No hice merge", texto)
        self.assertIn("no aparecieron checks", texto)

    def test_tiempo_agotado(self):
        pendiente = "validate              pending   0       https://github.com/daardavid/rancho/actions/runs/9/job/1\n"
        self.assertEqual(c.clasificar_ci(124, pendiente), "tiempo")
        self.assertEqual(c.accion_tras_ci("tiempo"), "detener")
        texto = c.mensaje_detencion_ci("R-16", "3", "tiempo", 30)
        self.assertIn("No hice merge", texto)
        self.assertIn("se agotaron 30 min", texto)

    def test_error_de_gh_no_es_rojo(self):
        self.assertEqual(c.clasificar_ci(1, "error connecting to api.github.com"), "error")
        self.assertEqual(c.accion_tras_ci("error"), "detener")

    def test_pendiente_no_se_mergea(self):
        pendiente = "validate              pending   0       https://github.com/daardavid/rancho/actions/runs/9/job/1\n"
        self.assertEqual(c.clasificar_ci(8, pendiente), "pendiente")
        self.assertEqual(c.accion_tras_ci("pendiente"), "detener")

    def test_cola_de_log(self):
        self.assertEqual(c.cola_texto("a\nb\nc\n", 2), "b\nc")

    def test_config_espera_al_ci(self):
        cfg = c.cargar_config()
        self.assertTrue(cfg["ci"]["esperar"])
        self.assertEqual(cfg["ci"]["timeout_min"], 30)

    def test_pull_request_incluye_integracion(self):
        texto = (c.RAIZ / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8")
        bloque = texto.split("push:", 1)[0]
        self.assertIn("integracion", bloque)
        self.assertIn("main", bloque)


class Reloj:
    def __init__(self):
        self.ahora = 1_000_000.0

    def monotonic(self):
        return self.ahora

    def sleep(self, segundos):
        self.ahora += segundos


class EsperaCI(unittest.TestCase):
    def setUp(self):
        self.dir = c.TRABAJO / "_test_ci"
        if self.dir.exists():
            shutil.rmtree(self.dir)
        self.fab = c.Fabrica({
            "ci": {"esperar": True, "timeout_min": 30},
            "repo": {"rama_base": "integracion", "prefijo_rama": "fabrica/"},
            "escalamiento": {"tareas_criticas": []},
        })
        self.tarea = c.Tarea("_test_ci", "prueba", False, "fabrica/")

    def tearDown(self):
        if self.dir.exists():
            shutil.rmtree(self.dir)

    def test_verde_no_escribe_log(self):
        def falso(cmd, **kwargs):
            self.assertEqual(cmd[:4], ["gh", "pr", "checks", "7"])
            self.assertIn("--watch", cmd)
            return subprocess.CompletedProcess(cmd, 0, SALIDA_VERDE, "")

        with patch.object(c, "correr", falso):
            self.assertEqual(self.fab.esperar_ci(self.tarea, "7"), "verde")
        self.assertFalse((self.dir / "ci.txt").exists())

    def test_rojo_guarda_el_log_y_entra_en_las_instrucciones(self):
        log = "\n".join(f"linea {i}" for i in range(200)) + "\nFALLA_UNICA\n"

        def falso(cmd, **kwargs):
            if cmd[:3] == ["gh", "pr", "checks"]:
                return subprocess.CompletedProcess(cmd, 1, SALIDA_ROJA, "")
            self.assertEqual(cmd, ["gh", "run", "view", "42", "--log-failed"])
            return subprocess.CompletedProcess(cmd, 0, log, "")

        with patch.object(c, "correr", falso):
            self.assertEqual(self.fab.esperar_ci(self.tarea, "7"), "rojo")
        texto = (self.dir / "ci.txt").read_text(encoding="utf-8")
        self.assertLessEqual(len(texto.splitlines()), c.LINEAS_LOG_CI)
        self.assertTrue(texto.strip().endswith("FALLA_UNICA"))
        self.assertIn("FALLA_UNICA", c.instrucciones_ci(self.tarea, 2))
        self.assertIn("ci.txt", c.instrucciones_ci(self.tarea, 2))

    def test_sin_checks_espera_y_se_detiene(self):
        reloj = Reloj()
        llamadas = []

        def falso(cmd, **kwargs):
            llamadas.append(cmd)
            return subprocess.CompletedProcess(cmd, 1, "", SIN_CHECKS)

        self.fab.cfg["ci"]["timeout_min"] = 1
        with patch.object(c.time, "monotonic", reloj.monotonic), \
                patch.object(c.time, "sleep", reloj.sleep), \
                patch.object(c, "correr", falso):
            estado = self.fab.esperar_ci(self.tarea, "7")
        self.assertEqual(estado, "sin_checks")
        self.assertGreaterEqual(len(llamadas), 2)
        self.assertFalse((self.dir / "ci.txt").exists())

    def test_tiempo_agotado_no_mergea(self):
        def falso(cmd, **kwargs):
            return subprocess.CompletedProcess(cmd, 124, "validate              pending   0       https://github.com/daardavid/rancho/actions/runs/9/job/1\n", "")

        with patch.object(c, "correr", falso):
            self.assertEqual(self.fab.esperar_ci(self.tarea, "7"), "tiempo")
        self.assertFalse((self.dir / "ci.txt").exists())

    def test_esperar_false_no_consulta_github(self):
        self.fab.cfg["ci"]["esperar"] = False

        def falso(cmd, **kwargs):
            raise AssertionError(cmd)

        with patch.object(c, "correr", falso):
            self.assertEqual(self.fab.esperar_ci(self.tarea, "7"), "verde")


if __name__ == "__main__":
    unittest.main()


class OrquestadorPorAntigravity(unittest.TestCase):
    """El orquestador prueba primero Opus por Antigravity y, si no responde, la suscripción de Claude (David, 6-dic)."""

    def setUp(self):
        self.dir = c.TRABAJO / "_test_orquestador"
        if self.dir.exists():
            shutil.rmtree(self.dir)
        self.dir.mkdir(parents=True)
        self.fab = c.Fabrica(c.cargar_config())
        self.tarea = c.Tarea("_test_orquestador", "prueba", True, "fabrica/")
        self.llamadas = []
        self.valida = EsquemaYRespuestas.VALIDA

    def tearDown(self):
        if self.dir.exists():
            shutil.rmtree(self.dir)

    def git_falso(self, *args, check=True):
        return "abc123" if args[:1] == ("rev-parse",) else ""

    def consultar(self, falso):
        with patch.object(c, "correr", falso), patch.object(c, "git", self.git_falso), \
                patch.object(c, "render", lambda plantilla, **valores: "Decide."), patch.object(c.time, "sleep", lambda s: None):
            return self.fab.pedir_claude(self.tarea, "x.md", "revision.json", "escalamiento_c1")

    def test_config_pide_antigravity_y_luego_claude(self):
        cfg = c.cargar_config()["claude"]
        self.assertEqual(cfg["orden"], ["antigravity", "claude"])
        self.assertTrue(cfg["antigravity"]["modelos"])

    def test_antigravity_responde_y_no_llama_a_claude(self):
        def falso(cmd, **kwargs):
            self.llamadas.append(cmd[0])
            self.assertEqual(cmd[0], "agy")
            self.assertIn("plan", cmd)
            return subprocess.CompletedProcess(cmd, 0, json.dumps({"status": "SUCCESS", "structured_output": self.valida}), "")

        self.assertEqual(self.consultar(falso), self.valida)
        self.assertEqual(self.llamadas, ["agy"])
        self.assertIn("Antigravity", self.fab.ultimo_orquestador)

    def test_antigravity_sin_cupo_pasa_a_claude(self):
        def falso(cmd, **kwargs):
            self.llamadas.append(cmd[0])
            if cmd[0] == "agy":
                return subprocess.CompletedProcess(cmd, 1, "", "quota exceeded: usage limit reached")
            self.assertIn("--effort", cmd)
            return subprocess.CompletedProcess(cmd, 0, json.dumps({"result": json.dumps(self.valida)}), "")

        self.assertEqual(self.consultar(falso), self.valida)
        self.assertEqual(self.llamadas[0], "agy")
        self.assertEqual(self.llamadas[-1], "claude")
        self.assertIn("Claude CLI", self.fab.ultimo_orquestador)

    def test_antigravity_con_json_malo_pasa_a_claude(self):
        def falso(cmd, **kwargs):
            self.llamadas.append(cmd[0])
            if cmd[0] == "agy":
                return subprocess.CompletedProcess(cmd, 0, json.dumps({"status": "SUCCESS", "structured_output": {"x": 1}}), "")
            return subprocess.CompletedProcess(cmd, 0, json.dumps({"result": json.dumps(self.valida)}), "")

        self.assertEqual(self.consultar(falso), self.valida)
        self.assertEqual(self.llamadas[-1], "claude")

    def test_sin_agy_instalado_pasa_a_claude(self):
        def falso(cmd, **kwargs):
            self.llamadas.append(cmd[0])
            if cmd[0] == "agy":
                raise FileNotFoundError("No encuentro 'agy' en el PATH.")
            return subprocess.CompletedProcess(cmd, 0, json.dumps({"result": json.dumps(self.valida)}), "")

        self.assertEqual(self.consultar(falso), self.valida)
        self.assertEqual(self.llamadas, ["agy", "claude"])

    def test_ninguno_responde(self):
        def falso(cmd, **kwargs):
            return subprocess.CompletedProcess(cmd, 1, "", "usage limit reached")

        with self.assertRaises(c.RevisorNoDisponible):
            self.consultar(falso)
