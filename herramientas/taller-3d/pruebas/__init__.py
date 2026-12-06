"""Pruebas sin GPU del taller de vacas.

Se corren desde `herramientas/taller-3d/`:

    python -m unittest discover -s pruebas -t . -v

No necesitan GPU, Drive, TRELLIS.2, UniRig ni fotos reales: todo es sintético y
los modelos se sustituyen por `MotorSimulado`. Cubren lo que pide INC-015 para
R-75: la configuración se valida, una licencia no permitida se rechaza, el mapeo
de huesos al esqueleto base de R-74 está completo y el manifiesto se escribe bien.
"""
