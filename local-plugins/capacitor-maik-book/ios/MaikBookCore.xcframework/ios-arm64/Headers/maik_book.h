#pragma once
#include <stdint.h>
typedef struct MaikBook MaikBook;
/* Opens index (.mbx) + book (.jsonl). NULL on failure, with an error string in *err (free with mb_free). */
MaikBook *mb_open(const char *mbx, const char *book, char **err);
/* JSON request -> JSON {"hits":[[score,row],...]} or {"error":...}. Free with mb_free. */
char *mb_search(const MaikBook *h, const char *req);
/* JSON [row ids] -> JSON {"rows":["<json line>",...]}. Free with mb_free. */
char *mb_rows(const MaikBook *h, const char *ids);
/* Maps the meaning-search vectors (int8, rows x dims). NULL on success, else an error string (free with mb_free). */
char *mb_open_vec(MaikBook *h, const char *path, uint32_t dims);
/* JSON {"q":[floats],"k":n,"scale":s} -> JSON {"hits":[[cosine,row],...]} or {"error":...}. Free with mb_free. */
char *mb_vec_search(const MaikBook *h, const char *req);
void mb_free(char *s);
void mb_close(MaikBook *h);
/* Multi-source (flag smd_maik_kb_sources): JSON [["mbx","book"],...]. Added in Rust; header in both slices must match. */
typedef struct MaikMultiBook MaikMultiBook;
MaikMultiBook *mb_multi_open(const char *pairs_json, char **err);
char *mb_multi_search(const MaikMultiBook *h, const char *req);
void mb_multi_close(MaikMultiBook *h);
