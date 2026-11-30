#pragma once
#include <stdint.h>
typedef struct MaikBook MaikBook;
/* Opens index (.mbx) + book (.jsonl). NULL on failure, with an error string in *err (free with mb_free). */
MaikBook *mb_open(const char *mbx, const char *book, char **err);
/* JSON request -> JSON {"hits":[[score,row],...]} or {"error":...}. Free with mb_free. */
char *mb_search(const MaikBook *h, const char *req);
/* JSON [row ids] -> JSON {"rows":["<json line>",...]}. Free with mb_free. */
char *mb_rows(const MaikBook *h, const char *ids);
void mb_free(char *s);
void mb_close(MaikBook *h);
