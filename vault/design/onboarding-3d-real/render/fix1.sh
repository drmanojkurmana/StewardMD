#!/bin/bash
cd /home/user/r; while pgrep -f "/all2.sh" >/dev/null; do sleep 5; done
python3 s_t.py 1000 36 neuron neuronlit ophthalmos narke osteon interactions tokos acctools --force > all_f.log 2>&1
