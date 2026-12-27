#!/bin/bash
cd /home/user/r; python3 s_t.py 1000 36 > all_t2.log 2>&1; python3 s_e.py cap 860 26 >> all_c.log 2>&1
