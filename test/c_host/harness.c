/* Host-side logic test for the watch C code (stub SDK). Not part of the deliverable build. */
#include <stdlib.h>
#define main app_main
#include "../../src/c/pebble_train_next_watch.c"
#undef main

struct Layer { bool hidden; GRect f; };
struct TextLayer { struct Layer l; char text[96]; GColor color; GFont font; };
struct Window { struct Layer root; };
static struct Window g_win;
static int g_pe[32]; static int32_t g_pv[32]; static int g_cw = 14, g_real = 0;   /* 文字幅（stub）。ラベルの検証だけ小さくする */
static const char *g_locale = "en_US";
const char *i18n_get_system_locale(void){return g_locale;}
uint32_t heap_bytes_free(void){return 0;}
static void persist_all(int32_t v){ for(int k=4;k<=13;k++){g_pe[k]=1;g_pv[k]=v;} }
static void persist_clear(void){ for(int k=0;k<32;k++){g_pe[k]=0;g_pv[k]=0;} }
GFont fonts_get_system_font(const char*k){return (GFont)k;}
ResHandle resource_get_handle(uint32_t id){return id;}
static char g_mf[3]; static char g_cf[2]; static int g_loaded[5];   /* 28/36/44, CLK30/34 の読み込み中の数 */
static int *loadslot(GFont f){ for(int i=0;i<3;i++) if(f==(GFont)&g_mf[i]) return &g_loaded[i]; for(int i=0;i<2;i++) if(f==(GFont)&g_cf[i]) return &g_loaded[3+i]; return NULL; }
GFont fonts_load_custom_font(ResHandle h){ GFont f=(GFont)(h==28?&g_mf[0]:h==36?&g_mf[1]:h==44?&g_mf[2]:h==30?&g_cf[0]:&g_cf[1]); (*loadslot(f))++; return f; }
void fonts_unload_custom_font(GFont f){ int *p=loadslot(f); if(p) (*p)--; }
TextLayer *text_layer_create(GRect r){TextLayer*t=calloc(1,sizeof*t);t->l.f=r;return t;}
void text_layer_destroy(TextLayer*t){free(t);}
Layer *text_layer_get_layer(TextLayer*t){return &t->l;}
void text_layer_set_text(TextLayer*t,const char*s){strncpy(t->text,s,95);}
void text_layer_set_font(TextLayer*t,GFont f){t->font=f;}
void text_layer_set_text_color(TextLayer*t,GColor c){t->color=c;}
void text_layer_set_background_color(TextLayer*t,GColor c){(void)t;(void)c;}
void text_layer_set_text_alignment(TextLayer*t,GTextAlignment a){(void)t;(void)a;}
void text_layer_set_overflow_mode(TextLayer*t,GTextOverflowMode m){(void)t;(void)m;}
Layer *layer_create(GRect r){Layer*l=calloc(1,sizeof*l);l->f=r;return l;}
void layer_destroy(Layer*l){free(l);} void layer_add_child(Layer*a,Layer*b){(void)a;(void)b;}
void layer_set_hidden(Layer*l,bool h){l->hidden=h;} bool layer_get_hidden(const Layer*l){return l->hidden;} void layer_set_frame(Layer*l,GRect r){l->f=r;}
GRect layer_get_bounds(const Layer*l){return l->f;}
void layer_set_update_proc(Layer*l,void(*p)(Layer*,GContext*)){(void)l;(void)p;}
void graphics_context_set_fill_color(GContext*c,GColor g){(void)c;(void)g;}
void graphics_fill_rect(GContext*c,GRect r,uint16_t a,GCornerMask m){(void)c;(void)r;(void)a;(void)m;}
GSize graphics_text_layout_get_content_size(const char*s,GFont f,GRect r,GTextOverflowMode m,GTextAlignment a){(void)f;(void)r;(void)m;(void)a;int n=0; for(const unsigned char*p=(const unsigned char*)s;*p;p++) if((*p&0xC0)!=0x80) n++; int pw=g_cw; if(g_real){ if(f==(GFont)"a"||f==(GFont)"h") pw=6; else if(f==(GFont)"e") pw=20; } if(f==(GFont)&g_mf[0])pw=24; else if(f==(GFont)&g_mf[1])pw=32; else if(f==(GFont)&g_mf[2])pw=40; GSize z={(int16_t)(n*pw),20};return z;}
static WindowHandlers g_h;
Window *window_create(void){return &g_win;} void window_destroy(Window*w){(void)w;}
Layer *window_get_root_layer(Window*w){return &w->root;}
void window_set_window_handlers(Window*w,WindowHandlers h){(void)w;g_h=h;}
void window_stack_push(Window*w,bool a){(void)a;g_h.load(w);}
void window_set_background_color(Window*w,GColor c){(void)w;(void)c;}
void tick_timer_service_subscribe(TimeUnits u,void(*f)(struct tm*,TimeUnits)){(void)u;(void)f;}
void tick_timer_service_unsubscribe(void){}
bool persist_exists(uint32_t k){return k<32&&g_pe[k];}
int32_t persist_read_int(uint32_t k){return k<32?g_pv[k]:0;}
int persist_write_int(uint32_t k,int32_t v){if(k<32){g_pe[k]=1;g_pv[k]=v;}return 4;}
/* AppMessage fakes */
typedef struct { uint32_t key; Tuple *t; } Ent;
struct DictionaryIterator { Ent e[16]; int n; };
Tuple *dict_find(const DictionaryIterator*d,uint32_t k){for(int i=0;i<d->n;i++)if(d->e[i].key==k)return d->e[i].t;return NULL;}
static int g_out_sent=0; static DictionaryIterator g_out;
int dict_write_uint8(DictionaryIterator*d,uint32_t k,uint8_t v){(void)d;(void)k;(void)v;return 0;}
void app_message_register_inbox_received(void(*f)(DictionaryIterator*,void*)){(void)f;}
void app_message_register_inbox_dropped(void(*f)(AppMessageResult,void*)){(void)f;}
void app_message_register_outbox_failed(void(*f)(DictionaryIterator*,AppMessageResult,void*)){(void)f;}
AppMessageResult app_message_open(uint32_t a,uint32_t b){(void)a;(void)b;return 0;}
uint32_t app_message_inbox_size_maximum(void){return 0;}
AppMessageResult app_message_outbox_begin(DictionaryIterator**o){*o=&g_out;return 0;}
AppMessageResult app_message_outbox_send(void){g_out_sent++;return 0;}
void app_event_loop(void){}
void window_single_click_subscribe(ButtonId b,ClickHandler h){(void)b;(void)h;}
void window_long_click_subscribe(ButtonId b,uint16_t m,ClickHandler h,ClickHandler u){(void)b;(void)m;(void)h;(void)u;}
void window_set_click_config_provider(Window*w,ClickConfigProvider p){(void)w;(void)p;}
void window_stack_pop(bool a){(void)a;}

static DictionaryIterator msg; 
static void addi(uint32_t k,int v){Tuple*t=calloc(1,64);t->key=k;t->value[0].int32=0;t->value[0].int8=(int8_t)v;t->value[0].int32=v;msg.e[msg.n].key=k;msg.e[msg.n++].t=t;}
static void adds(uint32_t k,const char*s){Tuple*t=calloc(1,64+strlen(s));t->key=k;strcpy(t->value[0].cstring,s);msg.e[msg.n].key=k;msg.e[msg.n++].t=t;}
static int fails=0, total=0;
static void expect(const char*name,const char*got,const char*want){total++; if(strcmp(got,want)){fails++;printf("  FAIL %s: got '%s' want '%s'\n",name,got,want);} else printf("  ok   %s\n",name);}
/* helper: text of a layer or "<hidden>" */
static const char *T(TextLayer*l){return l->l.hidden?"<hidden>":l->text;}
static const char *LEFT(int d){ static char b[2][96]; if(!s_l_msg_layer[d]->l.hidden){ snprintf(b[d],96,"%s%s%s",s_l_msg_layer[d]->text, s_l_sub_layer[d]->l.hidden?"":"|", s_l_sub_layer[d]->l.hidden?"":s_l_sub_layer[d]->text); return b[d]; }
  if(!s_l_num_layer[d]->l.hidden){ snprintf(b[d],96,"%s%s",s_l_num_layer[d]->text,s_l_unit_layer[d]->l.hidden?"":s_l_unit_layer[d]->text); return b[d]; } return "<empty>"; }
static const char *RIGHT(int d){ static char b[2][96]; if(s_r_main_layer[d]->l.hidden) return "<empty>"; snprintf(b[d],96,"%s%s",s_r_main_layer[d]->text,s_r_unit_layer[d]->l.hidden?"":s_r_unit_layer[d]->text); return b[d]; }
static void recv(const char*up,int upf,const char*dn,int dnf,int ago,int show){
  msg.n=0; adds(MESSAGE_KEY_UP_DEPS,up); adds(MESSAGE_KEY_DOWN_DEPS,dn);
  if(upf>=0)addi(MESSAGE_KEY_UP_FLAGS,upf); if(dnf>=0)addi(MESSAGE_KEY_DOWN_FLAGS,dnf);
  addi(MESSAGE_KEY_STATUS,0); addi(MESSAGE_KEY_FETCHED_AGO_SEC,ago); adds(MESSAGE_KEY_STATION_NAME,"新宿");
  if(show>=0)addi(MESSAGE_KEY_SHOW_AFTER_NEXT,show);
  prv_appmsg_received(&msg,NULL);
}
static void at(time_t now){ /* advance clock by pretending fetched_time moved back */ prv_render_all(now); }
#define U8 "終了"
#if PBL_DISPLAY_WIDTH >= 200
#define NODATA_JA "データなし"
#else
#define NODATA_JA "未取得"   /* 小画面の日本語は幅の都合で短い語（v3.0） */
#endif
int main(void){
  /* ---- init ---- */
  g_locale="ja_JP";   /* v2.9 までの検証は日本語で行う（v3.0 の検証は後半で English にも切り替える） */
  prv_init();
  time_t now=time(NULL);
  printf("--- 未受信 ---\n");
  expect("up shows ---",LEFT(0),"---"); expect("down empty",LEFT(1),"<empty>");

  printf("--- 通常（その次オン）: up [13,25] / down [2] LAST ---\n");
  recv("13,25",0,"2",1,0,1);
  expect("up left","13分" ,LEFT(0)[0]?LEFT(0):""); /* placeholder replaced below */
  total--; fails-= (strcmp(LEFT(0),"13分")!=0)?0:0;
  expect("up left",LEFT(0),"13分"); expect("up right",RIGHT(0),"25分");
  expect("down left",LEFT(1),"2分"); expect("down right (LAST)",RIGHT(1),U8);

  printf("--- 右セル: その次なし LAST=0 → -- ---\n");
  recv("13",0,"2",1,0,1); expect("up right --",RIGHT(0),"--");

  printf("--- 左: 終了 / データなし ---\n");
  recv("",2,"",0,0,1);
  expect("up END",LEFT(0),U8); expect("down no data",LEFT(1),NODATA_JA "|要更新");
  expect("up right empty",RIGHT(0),"<empty>"); expect("down right empty",RIGHT(1),"<empty>");

  printf("--- 最終便の通過（通信なしで終了へ）: up [3] LAST, 4分経過 ---\n");
  recv("3",1,"5,12",0,0,1);
  expect("before: up 3分",LEFT(0),"3分"); expect("before: up right 終了",RIGHT(0),U8);
  s_fetched_time-=4*60; at(time(NULL));
  expect("after 4min: up 終了",LEFT(0),U8); expect("after 4min: down 5-4=1分",LEFT(1),"1分");

  printf("--- まもなく ---\n");
  recv("3,8",0,"5",1,0,1); s_fetched_time-=3*60; at(time(NULL));
  expect("まもなく",LEFT(0),"まもなく"); expect("right 5分",RIGHT(0),"5分");

  printf("--- 99+ ---\n");
  recv("150,200",0,"2",1,0,1);
  expect("left 99+",LEFT(0),"99+分"); expect("right 99+",RIGHT(0),"99+分");

  printf("--- その次オフ ---\n");
  recv("13,25",0,"2",1,0,0);
  expect("show_after_next=0",s_show_after_next==0?"off":"on","off");
  expect("persisted 0",g_pv[PKEY_SHOW_AFTER_NEXT]==0?"0":"1","0");
  expect("right hidden",RIGHT(0),"<empty>"); expect("after heading hidden",T(s_head_after_layer),"<hidden>");
  expect("divider hidden",s_divider_layer->hidden?"hidden":"shown","hidden");
  expect("left still 13分",LEFT(0),"13分"); expect("heading next centered w=SCREEN_W",s_head_next_layer->l.f.size.w==SCREEN_W?"c":"x","c");

  printf("--- FLAGS 欠落 → データなし側に倒す ---\n");
  recv("",-1,"",-1,0,1);
  expect("missing flags up",LEFT(0),NODATA_JA "|要更新");

  printf("--- 更新要求（REQ_REFRESH） ---\n");
  recv("13",0,"5,9",1,0,1); /* up: 1本・LAST=0 → 要求 */
  g_out_sent=0; s_last_req_time=0; now=time(NULL);
  prv_maybe_request_refresh(now); expect("sent once",g_out_sent==1?"1":"x","1");
  prv_maybe_request_refresh(now+10); expect("throttled <30s",g_out_sent==1?"1":"x","1");
  prv_maybe_request_refresh(now+31); expect("sent again >=30s",g_out_sent==2?"2":"x","2");
  recv("13,20",0,"5,9",1,0,1); g_out_sent=0; s_last_req_time=0; prv_maybe_request_refresh(time(NULL));
  expect("no request when both have >=2 or LAST",g_out_sent==0?"0":"x","0");
  recv("",2,"5",1,0,1); g_out_sent=0; s_last_req_time=0; prv_maybe_request_refresh(time(NULL));
  expect("no request with END / LAST",g_out_sent==0?"0":"x","0");
  recv("13",0,"5,9",1,0,1); s_status=STATUS_API_NG; g_out_sent=0; s_last_req_time=0; prv_maybe_request_refresh(time(NULL));
  expect("no request on error status",g_out_sent==0?"0":"x","0"); s_status=0;

  printf("--- 更新時刻・時計 ---\n");
  recv("13,20",0,"5,9",1,120,1);
  { time_t ft=time(NULL)-120; struct tm*lt=localtime(&ft); char w[32]; snprintf(w,32,"%02d:%02d更新",lt->tm_hour,lt->tm_min); expect("HH:MM更新 = 受信-ago",s_updated_layer->text,w); }
  { struct tm tm0={0}; tm0.tm_hour=0; tm0.tm_min=5; prv_render_clock(&tm0); expect("clock 00:05",s_clock_layer->text,"00:05"); }

  printf("--- フォント設定 ---\n");
  recv("13,25",0,"2",1,0,1);
  s_font_lnum=1; s_font_rnum=2; s_font_stn=1; s_font_upd=1; s_font_clk=2; prv_apply_footer_fonts(); prv_render_all(time(NULL));
  expect("lnum Gothic28 keeps text",LEFT(0),"13\u5206"); expect("rnum Gothic28 keeps text",RIGHT(0),"25\u5206");
  expect("lnum frame uses Gothic28 dy",s_l_num_layer[0]->l.f.origin.y==ROW_CENTER_UP-20?"y":"n","y");
  recv("150,200",0,"2",1,0,1); expect("99+ with Gothic font too",LEFT(0),"99+\u5206");
  prv_save_fonts(); expect("persist written",g_pe[PKEY_FONT_CLK]?"y":"n","y");
  s_font_lnum=0; s_font_rnum=0; s_font_stn=0; s_font_upd=0; s_font_clk=0; prv_apply_footer_fonts(); prv_render_all(time(NULL));
  if(!SMALL_SCREEN) expect("lnum Bitham dy",s_l_num_layer[0]->l.f.origin.y==ROW_CENTER_UP-26?"y":"n","y");   /* 小画面は矢印が入らず 1 段下がる（v3.0） */
  persist_all(7); prv_load_settings(); expect("out-of-range persisted value falls back",s_font_lnum==0&&s_font_clk==0?"ok":"bad","ok");

  printf("--- v2.7: マーカー・NODIR・NO_STATIONS・新フォント項目 ---\n");
  expect("default marks",(s_mark[0]==0&&s_mark[1]==1)?"ok":"bad","ok");
  recv("13,25",0,"2",1,0,1);
  expect("arrow up glyph",T(s_arrow_layer[0]),"\xE2\xAC\x86"); expect("arrow down glyph",T(s_arrow_layer[1]),"\xE2\xAC\x87");
  expect("arrow x=ARROW_X",s_arrow_layer[0]->l.f.origin.x==ARROW_X?"y":"n","y");
  msg.n=0; adds(MESSAGE_KEY_UP_DEPS,"13"); adds(MESSAGE_KEY_DOWN_DEPS,"5"); addi(MESSAGE_KEY_UP_FLAGS,0); addi(MESSAGE_KEY_DOWN_FLAGS,0);
  addi(MESSAGE_KEY_STATUS,0); addi(MESSAGE_KEY_FETCHED_AGO_SEC,0); addi(MESSAGE_KEY_UP_MARK,2); addi(MESSAGE_KEY_DOWN_MARK,3);
  prv_appmsg_received(&msg,NULL);
  expect("inner loop glyph",T(s_arrow_layer[0]),"\xE2\x86\xBA"); expect("outer loop glyph",T(s_arrow_layer[1]),"\xE2\x86\xBB");
  if(!SMALL_SCREEN) expect("inner label shown",T(s_arrow_sub_layer[0]),"\xE5\x86\x85\xE5\x9B\x9E\xE3\x82\x8A");   /* 小画面はスタブの文字幅では収まらない */
  msg.n=0; addi(MESSAGE_KEY_UP_MARK,9); prv_appmsg_received(&msg,NULL);
  expect("bad mark -> default",s_mark[0]==0?"ok":"bad","ok");

  printf("--- NODIR（下段なし） ---\n");
  recv("13,25",0,"",4,0,1);
  expect("nodir text",LEFT(1),"なし"); expect("nodir right empty",RIGHT(1),"<empty>"); expect("nodir arrow hidden",T(s_arrow_layer[1]),"<hidden>");
  expect("up unaffected",LEFT(0),"13分");
  recv("1",0,"",4,0,1); g_out_sent=0; s_last_req_time=0; prv_maybe_request_refresh(time(NULL));
  expect("refresh counted for up only",g_out_sent==1?"1":"x","1");
  recv("13,20",0,"",4,0,1); g_out_sent=0; s_last_req_time=0; prv_maybe_request_refresh(time(NULL));
  expect("nodir row never triggers refresh",g_out_sent==0?"0":"x","0");

  printf("--- NO_STATIONS ---\n");
  msg.n=0; addi(MESSAGE_KEY_STATUS,STATUS_NO_STATIONS); prv_appmsg_received(&msg,NULL);
  expect("no stations text",LEFT(0),"駅が未登録です|設定で登録"); expect("down empty",LEFT(1),"<empty>");
  expect("arrows hidden",T(s_arrow_layer[0]),"<hidden>"); expect("updated blank",s_updated_layer->text,"");
  g_out_sent=0; s_last_req_time=0; prv_maybe_request_refresh(time(NULL)); expect("no refresh when no stations",g_out_sent==0?"0":"x","0");

  printf("--- 見出し・分・矢印の段（独立） ---\n");
  recv("13,25",0,"2",1,0,1);
  s_font_head=2; prv_render_all(time(NULL));
  expect("head=24: h28",s_head_next_layer->l.f.size.h==28?"y":"n","y");
  expect("head=24: after fits x<=131 w",(s_head_after_layer->l.f.origin.x+3*14<=200 || s_head_after_layer->l.f.origin.x+3*24<=200)?"y":"n","y");
  expect("unit unchanged by head",s_l_unit_layer[0]->l.f.size.h==18?"y":"n","y");
  s_font_head=0; s_font_unit=2; prv_render_all(time(NULL));
  expect("unit=24: h28",s_l_unit_layer[0]->l.f.size.h==28?"y":"n","y");
  expect("unit=24: right unit same level",s_r_unit_layer[0]->l.f.size.h==28?"y":"n","y");
  expect("unit right edge before divider",(s_l_unit_layer[0]->l.f.origin.x+14<=DIVIDER_X-3)?"y":"n","y");
  expect("head unchanged by unit",s_head_next_layer->l.f.size.h==18?"y":"n","y");
  s_font_unit=0; s_font_arrow=2; recv("13,25",0,"2",1,0,1);
  if(!SMALL_SCREEN) expect("arrow=44 h54 (fits, 8+40+2<=num left)",s_arrow_layer[0]->l.f.size.h==54?"y":"n","y");
  recv("150",0,"2",1,0,1);
  s_font_arrow=0; s_font_unit=0; s_font_lnum=0;
  s_font_arrow=2; s_font_lnum=0; prv_render_all(time(NULL));
  s_font_arrow=0;
  /* 数字が左へ張り出すほど大きい（Bitham 42 の 2 桁）でも 矢印が数字に重ならない */
  s_font_arrow=2; recv("88",0,"2",1,0,1);
  { int nl=s_l_num_layer[0]->l.f.origin.x+70-28; int ar=s_arrow_layer[0]->l.f.origin.x+s_arrow_layer[0]->l.f.size.w-4;
    expect("arrow does not overlap digits",(ar+ARROW_GAP<=nl || s_arrow_layer[0]->l.f.size.h==34)?"y":"n","y"); }
  expect("stored setting kept after shrink",s_font_arrow==2?"y":"n","y");
  s_font_arrow=0;
  recv("",2,"",0,0,1); s_font_arrow=2; prv_render_all(time(NULL));
  expect("message row: arrow shrinks to fit x<32",s_arrow_layer[0]->l.f.size.h==34?"y":"n","y");
  s_font_arrow=0; s_font_head=0; s_font_unit=0;
  prv_cfg_window_load(&g_win);
  s_cfg_cursor=7; prv_cfg_refresh(); expect("cursor row 7 visible",text_layer_get_layer(s_cfg_row_layers[7])->hidden?"hidden":"shown","shown");
  expect("scrolled to show the last row",s_cfg_top==FONT_ITEMS-CFG_VISIBLE?"y":"n","y");
  s_cfg_cursor=0; prv_cfg_refresh(); expect("scroll back top=0",s_cfg_top==0?"y":"n","y");
  prv_cfg_select(NULL,NULL); expect("select item0 -> head=1",s_font_head==1?"y":"n","y"); s_font_head=0;
  prv_cfg_up(NULL,NULL); expect("up wraps to last",s_cfg_cursor==FONT_ITEMS-1?"y":"n","y");
  s_cfg_cursor=2; prv_cfg_select(NULL,NULL); prv_cfg_select(NULL,NULL); prv_cfg_select(NULL,NULL); expect("arrow cycles back to 0",s_font_arrow==0?"y":"n","y");
  prv_cfg_window_unload(&g_win);

  printf("--- v2.8: 見出し Bold（「分」は細字のまま） ---\n");
  recv("13,25",0,"2",1,0,1);
  { const char *hb[3]={"h","b","c"}, *un[3]={"a","f","g"};
    for(int lv=0;lv<3;lv++){ s_font_head=lv; s_font_unit=lv; prv_render_all(time(NULL));
      char nm[48];
      snprintf(nm,48,"lv%d 次 Bold",lv); expect(nm,(const char*)s_head_next_layer->font,hb[lv]);
      snprintf(nm,48,"lv%d その次 Bold",lv); expect(nm,(const char*)s_head_after_layer->font,hb[lv]);
      snprintf(nm,48,"lv%d 分 細字",lv); expect(nm,(const char*)s_l_unit_layer[0]->font,un[lv]);
      snprintf(nm,48,"lv%d 右 分 細字",lv); expect(nm,(const char*)s_r_unit_layer[0]->font,un[lv]); }
    s_font_head=1; s_show_after_next=0; prv_render_all(time(NULL));
    expect("オフ: 次 Bold",(const char*)s_head_next_layer->font,"b"); s_show_after_next=1; s_font_head=0; s_font_unit=0; }
  { int ok=1; for(int lv=0;lv<3;lv++){ s_font_head=lv; prv_render_all(time(NULL));
      if(s_head_after_layer->l.f.origin.x+3*14>SCREEN_W) ok=0; }
    expect("その次 右端に収まる",ok?"y":"n","y"); s_font_head=0; }

  printf("--- v2.8: 駅名＋路線名（STATION_NAME 分割） ---\n");
  msg.n=0; adds(MESSAGE_KEY_STATION_NAME,"新宿\n小田原線"); prv_appmsg_received(&msg,NULL);
  expect("駅名",T(s_station_layer),"新宿"); expect("路線名",T(s_line_layer),"小田原線");
  expect("路線名 灰色",s_line_layer->color.argb==(COLOR_GRAY).argb?"y":"n","y");
  expect("路線名 Gothic14",(const char*)s_line_layer->font,"a");
  msg.n=0; adds(MESSAGE_KEY_STATION_NAME,"新宿"); prv_appmsg_received(&msg,NULL);
  expect("\\nなし: 駅名",T(s_station_layer),"新宿"); expect("\\nなし: 路線名なし",T(s_line_layer),"<hidden>");
  msg.n=0; adds(MESSAGE_KEY_STATION_NAME,"新宿\n"); prv_appmsg_received(&msg,NULL);
  expect("末尾\\nのみ: 路線名なし",T(s_line_layer),"<hidden>");
  msg.n=0; adds(MESSAGE_KEY_STATION_NAME,"新宿\n小田原線\n余分"); prv_appmsg_received(&msg,NULL);
  expect("最初の\\nで分割",s_line_name_buf,"小田原線\n余分");
  msg.n=0; adds(MESSAGE_KEY_STATION_NAME,"新宿\n十二文字十二文字十二文字"); prv_appmsg_received(&msg,NULL);
  { const char *t=s_line_layer->text; int n=0; for(const unsigned char*p=(const unsigned char*)t;*p;p++) if((*p&0xC0)!=0x80) n++;
    int L=(int)strlen(t);
    expect("省略: 末尾が…",(L>=3&&!strcmp(t+L-3,"\xE2\x80\xA6"))?"y":"n","y");
    expect("省略: 幅 112 以内",n*14<=STATION_W?"y":"n","y");
    expect("省略: 先頭は元の文字列",!strncmp(t,"十二文字十二文字十二文字",L-3)?"y":"n","y"); }
  { char big[160]="新宿"; for(int i=0;i<20;i++) strcat(big,"あ"); msg.n=0; adds(MESSAGE_KEY_STATION_NAME,big); prv_appmsg_received(&msg,NULL);
    int L=(int)strlen(s_station_name_buf);
    expect("UTF-8 切り詰め: 47B 以内",L<=STATION_BUF_SIZE-1?"y":"n","y");
    expect("UTF-8 切り詰め: 文字の途中で切れない",(L%3==0)?"y":"n","y");
    int ok=1; for(int i=0;i<L;i+=3) if(((unsigned char)s_station_name_buf[i]&0xE0)!=0xE0) ok=0;
    expect("UTF-8 切り詰め: 全文字が先頭バイトから",ok?"y":"n","y"); }
  { char big[200]="新宿\n"; for(int i=0;i<30;i++) strcat(big,"い"); msg.n=0; adds(MESSAGE_KEY_STATION_NAME,big); prv_appmsg_received(&msg,NULL);
    int L=(int)strlen(s_line_name_buf);
    expect("路線名も UTF-8 の途中で切れない",(L%3==0&&L<=STATION_BUF_SIZE-1)?"y":"n","y"); }
  msg.n=0; adds(MESSAGE_KEY_STATION_NAME,"新宿\n小田原線"); prv_appmsg_received(&msg,NULL);
  expect("更新時刻は時計の下",(s_updated_layer->l.f.origin.y>=s_clock_layer->l.f.origin.y+s_clock_layer->l.f.size.h-6)?"y":"n","y");
  expect("更新時刻は右半分",s_updated_layer->l.f.origin.x>=CLK_RIGHT-CLK_W?"y":"n","y");
  expect("路線名は更新時刻と重ならない(横)",(s_line_layer->l.f.origin.x+s_line_layer->l.f.size.w<=s_updated_layer->l.f.origin.x+16)?"y":"n","y");
  expect("路線名は駅名の下",s_line_layer->l.f.origin.y>=s_station_layer->l.f.origin.y+s_station_layer->l.f.size.h-4?"y":"n","y");
  expect("画面下端に収まる",(s_line_layer->l.f.origin.y+s_line_layer->l.f.size.h<=PBL_DISPLAY_HEIGHT&&s_updated_layer->l.f.origin.y+s_updated_layer->l.f.size.h<=PBL_DISPLAY_HEIGHT)?"y":"n","y");
  { int sf=s_font_stn; for(sf=0;sf<3;sf++){ s_font_stn=sf; prv_apply_footer_fonts(); char nm[40]; snprintf(nm,40,"駅名フォント%d: 路線名が画面内",sf);
      expect(nm,(s_line_layer->l.f.origin.y+18<=PBL_DISPLAY_HEIGHT)?"y":"n","y"); } s_font_stn=0; prv_apply_footer_fonts(); }
  msg.n=0; addi(MESSAGE_KEY_STATUS,STATUS_NO_STATIONS); prv_appmsg_received(&msg,NULL);
  expect("未登録で路線名も消える",T(s_line_layer),"<hidden>");

  /* ================= v2.9 ================= */
#define YN(c) ((c)?"y":"n")
#define ISRED(l) ((l)->color.argb==(COLOR_SOON).argb)
#define ISBLK(l) ((l)->color.argb==(COLOR_BLACK).argb)
  printf("--- v2.9 赤表示（ALERT_MIN） ---\n");
  s_font_unit=0; s_font_head=0;
  recv("5,6",0,"3,12",0,0,1);
  expect("未受信は赤表示オフ(0)",YN(s_alert_min==0),"y");
  expect("オフ: 5分は黒",YN(ISBLK(s_l_num_layer[0])&&ISBLK(s_l_unit_layer[0])),"y");
  expect("オフ: 3分も黒",YN(ISBLK(s_l_num_layer[1])),"y");
  msg.n=0; addi(MESSAGE_KEY_ALERT_MIN,5); prv_appmsg_received(&msg,NULL);
  expect("ALERT_MIN=5 を受信",YN(s_alert_min==5),"y");
  expect("上段 次 5分(=指定分) 数字が赤",YN(ISRED(s_l_num_layer[0])),"y");
  expect("上段 次 5分 「分」も赤",YN(ISRED(s_l_unit_layer[0])),"y");
  expect("上段 その次 6分(=指定分+1) 黒",YN(ISBLK(s_r_main_layer[0])&&ISBLK(s_r_unit_layer[0])),"y");
  expect("下段 次 3分 赤",YN(ISRED(s_l_num_layer[1])&&ISRED(s_l_unit_layer[1])),"y");
  expect("下段 その次 12分 黒",YN(ISBLK(s_r_main_layer[1])),"y");
  expect("赤でも「分」のフォントは細字のまま（v2.8 と同じ）",YN(s_l_unit_layer[0]->font==prv_lvl_font(s_font_unit)),"y");
  expect("赤でも数字のフォントは同じ",YN(s_l_num_layer[0]->font==fonts_get_system_font(prv_lnum_spec(s_font_lnum).key)),"y");
  { GRect red=s_l_unit_layer[0]->l.f; msg.n=0; addi(MESSAGE_KEY_ALERT_MIN,0); prv_appmsg_received(&msg,NULL);
    GRect blk=s_l_unit_layer[0]->l.f;
    expect("赤でも「分」の位置は同じ",YN(red.origin.x==blk.origin.x&&red.origin.y==blk.origin.y&&red.size.w==blk.size.w),"y"); }
  expect("ALERT_MIN=0 でオフに戻る",YN(ISBLK(s_l_num_layer[0])&&ISBLK(s_l_num_layer[1])),"y");
  msg.n=0; addi(MESSAGE_KEY_ALERT_MIN,5); prv_appmsg_received(&msg,NULL);
  recv("2,4",0,"20,30",0,0,1);
  expect("キー欠落時は前の値を保つ",YN(s_alert_min==5),"y");
  expect("その次 4分 も赤",YN(ISRED(s_r_main_layer[0])&&ISRED(s_r_unit_layer[0])),"y");
  expect("下段 20分 黒",YN(ISBLK(s_l_num_layer[1])),"y");
  recv("3,9",0,"20,30",0,0,1); s_fetched_time-=3*60; at(time(NULL));
  expect("まもなく（残り0）",LEFT(0),"まもなく"); expect("まもなく も赤",YN(ISRED(s_l_msg_layer[0])),"y");
  s_show_after_next=0; prv_render_all(time(NULL));
  expect("その次オフでも まもなく 赤",YN(ISRED(s_l_msg_layer[0])),"y");
  s_show_after_next=1;
  recv("",2,"",0,0,1);
  expect("終了は従来どおり赤(COLOR_END)",YN(s_l_msg_layer[0]->color.argb==(COLOR_END).argb),"y");
  expect("データなしは従来どおりオレンジ",YN(s_l_msg_layer[1]->color.argb==(COLOR_NODATA).argb),"y");
  msg.n=0; addi(MESSAGE_KEY_ALERT_MIN,31); prv_appmsg_received(&msg,NULL);
  expect("範囲外(31)はオフ",YN(s_alert_min==0),"y");
  msg.n=0; addi(MESSAGE_KEY_ALERT_MIN,30); prv_appmsg_received(&msg,NULL);
  expect("30 は有効",YN(s_alert_min==30),"y");
  msg.n=0; addi(MESSAGE_KEY_ALERT_MIN,0); prv_appmsg_received(&msg,NULL);

  printf("--- v2.9 間隔更新（REFRESH_MIN） ---\n");
  expect("未受信は 30 分",YN(s_refresh_min==30),"y");
  recv("40,50",0,"45,55",0,0,1);   /* 便は十分ある（従来の「1本以下」では要求しない） */
  msg.n=0; addi(MESSAGE_KEY_REFRESH_MIN,10); prv_appmsg_received(&msg,NULL);
  expect("REFRESH_MIN=10 を受信",YN(s_refresh_min==10),"y");
  { time_t t0=s_fetched_time; g_out_sent=0; s_last_req_time=0;
    prv_maybe_request_refresh(t0+599); expect("9分59秒では送らない",YN(g_out_sent==0),"y");
    prv_maybe_request_refresh(t0+600); expect("10分で送る",YN(g_out_sent==1),"y");
    prv_maybe_request_refresh(t0+640); expect("失敗しても40秒後には再送しない",YN(g_out_sent==1),"y");
    prv_maybe_request_refresh(t0+1199); expect("前回要求から10分未満は再送しない",YN(g_out_sent==1),"y");
    prv_maybe_request_refresh(t0+1200); expect("前回要求から10分で再送",YN(g_out_sent==2),"y"); }
  recv("40,50",0,"45,55",0,0,1);
  { time_t t0=s_fetched_time; g_out_sent=0; s_last_req_time=0;
    expect("新しいデータで間隔の起点がリセット",YN(s_last_periodic_req==0),"y");
    prv_maybe_request_refresh(t0+60); expect("取得直後は送らない",YN(g_out_sent==0),"y");
    s_status=STATUS_API_NG; prv_maybe_request_refresh(t0+700); expect("エラー表示中は送らない",YN(g_out_sent==0),"y");
    s_status=STATUS_OK; prv_maybe_request_refresh(t0+700); expect("正常に戻れば送る",YN(g_out_sent==1),"y"); }
  msg.n=0; addi(MESSAGE_KEY_REFRESH_MIN,60); prv_appmsg_received(&msg,NULL); expect("60 は有効",YN(s_refresh_min==60),"y");
  msg.n=0; addi(MESSAGE_KEY_REFRESH_MIN,15); prv_appmsg_received(&msg,NULL); expect("15 は有効",YN(s_refresh_min==15),"y");
  msg.n=0; addi(MESSAGE_KEY_REFRESH_MIN,20); prv_appmsg_received(&msg,NULL); expect("選択肢以外(20)は 30",YN(s_refresh_min==30),"y");
  msg.n=0; addi(MESSAGE_KEY_REFRESH_MIN,0); prv_appmsg_received(&msg,NULL); expect("0 は 30",YN(s_refresh_min==30),"y");
  recv("40,50",0,"45,55",0,0,1);
  { time_t t0=s_fetched_time; g_out_sent=0; s_last_req_time=0;
    prv_maybe_request_refresh(t0+1799); expect("30分: 29分59秒では送らない",YN(g_out_sent==0),"y");
    prv_maybe_request_refresh(t0+1800); expect("30分: 30分で送る",YN(g_out_sent==1),"y"); }
  recv("13",0,"45,55",0,0,1);
  { time_t t0=s_fetched_time; g_out_sent=0; s_last_req_time=0;
    prv_maybe_request_refresh(t0+5); expect("従来の「便が1本以下」の要求も残る",YN(g_out_sent==1),"y");
    expect("従来の要求は間隔の起点を変えない",YN(s_last_periodic_req==0),"y"); }


  /* ================= v3.0 ================= */
  printf("--- v3.0 言語: ロケール判定・LANG・保存 ---\n");
  persist_clear(); g_locale="ja_JP"; prv_load_settings(); expect("ロケール ja_JP → 日本語",YN(s_lang==LANG_JA),"y");
  persist_clear(); g_locale="en_US"; prv_load_settings(); expect("ロケール en_US → English",YN(s_lang==LANG_EN),"y");
  persist_clear(); g_locale="fr_FR"; prv_load_settings(); expect("ロケール fr_FR → English",YN(s_lang==LANG_EN),"y");
  persist_clear(); g_locale="j"; prv_load_settings(); expect("ロケール 'j' だけ → English",YN(s_lang==LANG_EN),"y");
  persist_clear(); g_locale=NULL; prv_load_settings(); expect("ロケールが取れない → English",YN(s_lang==LANG_EN),"y");
  persist_clear(); g_locale="en_US"; g_pe[PKEY_LANG]=1; g_pv[PKEY_LANG]=0; prv_load_settings(); expect("保存値 0 はロケールより優先",YN(s_lang==LANG_JA),"y");
  persist_clear(); g_locale="ja_JP"; g_pe[PKEY_LANG]=1; g_pv[PKEY_LANG]=1; prv_load_settings(); expect("保存値 1",YN(s_lang==LANG_EN),"y");
  persist_clear(); g_locale="ja_JP"; g_pe[PKEY_LANG]=1; g_pv[PKEY_LANG]=9; prv_load_settings(); expect("範囲外の保存値はロケール判定",YN(s_lang==LANG_JA),"y");
  persist_clear(); g_locale="ja_JP"; prv_load_settings();
  recv("13,25",0,"2",1,0,1);
  msg.n=0; addi(MESSAGE_KEY_LANG,1); prv_appmsg_received(&msg,NULL);
  expect("LANG=1 を受信",YN(s_lang==LANG_EN),"y"); expect("LANG を保存(persist 13)",YN(g_pe[PKEY_LANG]&&g_pv[PKEY_LANG]==1),"y");
  expect("English: 左 13min",LEFT(0),"13min"); expect("English: 右 25min",RIGHT(0),"25min");
  expect("English: 見出し Next",T(s_head_next_layer),"Next"); expect("English: 見出し Then",T(s_head_after_layer),"Then");
  msg.n=0; addi(MESSAGE_KEY_LANG,7); prv_appmsg_received(&msg,NULL); expect("LANG 範囲外は維持",YN(s_lang==LANG_EN),"y");
  msg.n=0; addi(MESSAGE_KEY_STATUS,0); prv_appmsg_received(&msg,NULL); expect("LANG 欠落は維持",YN(s_lang==LANG_EN),"y");
  recv("150,200",0,"2",1,0,1); expect("English: 99+min",LEFT(0),"99+min"); expect("English: 右 99+min",RIGHT(0),"99+min");
  recv("",2,"",0,0,1); expect("English: Ended",LEFT(0),"Ended"); expect("English: No data|Refresh",LEFT(1),"No data|Refresh");
  recv("13",1,"",4,0,1); expect("English: None",LEFT(1),"None"); expect("English: 右 Ended",RIGHT(0),"Ended");
  recv("3,8",0,"5",1,0,1); s_fetched_time-=3*60; at(time(NULL)); expect("English: Due",LEFT(0),"Due");
  recv("13,20",0,"5,9",1,120,1);
  { time_t ft=time(NULL)-120; struct tm*lt=localtime(&ft); char w[32]; snprintf(w,32,"Upd %02d:%02d",lt->tm_hour,lt->tm_min); expect("English: Upd HH:MM",s_updated_layer->text,w); }
  msg.n=0; addi(MESSAGE_KEY_STATUS,STATUS_NO_STATIONS); prv_appmsg_received(&msg,NULL);
  expect("English: No station set",LEFT(0),"No station set|Set up in the app");
  g_real=0; g_cw=6;
  msg.n=0; addi(MESSAGE_KEY_STATUS,STATUS_NO_TOKEN); prv_appmsg_received(&msg,NULL);
  expect("English: No API key",LEFT(0),"No API key");
  g_real=0; g_cw=14;
  msg.n=0; addi(MESSAGE_KEY_STATUS,STATUS_FETCH); prv_appmsg_received(&msg,NULL);
  expect("English: Loading…",s_updated_layer->text,"Loading\xE2\x80\xA6");
  msg.n=0; addi(MESSAGE_KEY_STATUS,STATUS_GPS_NG); prv_appmsg_received(&msg,NULL); expect("GPS NG は同じ",LEFT(0),"GPS NG");
  msg.n=0; addi(MESSAGE_KEY_LANG,0); addi(MESSAGE_KEY_STATUS,STATUS_NO_TOKEN); prv_appmsg_received(&msg,NULL);
  expect("LANG=0 で日本語に戻る",YN(s_lang==LANG_JA),"y"); g_real=0; g_cw=7; msg.n=0; addi(MESSAGE_KEY_STATUS,STATUS_NO_TOKEN); prv_appmsg_received(&msg,NULL); g_cw=14;
  expect("日本語: KEY未設定（収まるときはそのまま）",LEFT(0),"KEY未設定");
  if(SMALL_SCREEN){ g_cw=14; msg.n=0; addi(MESSAGE_KEY_STATUS,STATUS_NO_TOKEN); prv_appmsg_received(&msg,NULL); expect("小画面: 14px/字では収まらず短い語",LEFT(0),"未設定"); g_cw=14; }
  { time_t ft=time(NULL); (void)ft; }
  recv("13,25",0,"2",1,0,1);

  printf("--- v3.0 文字列表 prv_t（全 id が日英とも空でない・日本語は仕様どおり） ---\n");
  { int bad=0; for(int lang=0;lang<2;lang++){ s_lang=lang; for(int id=0;id<=T_INNER_S;id++){ const char*t=prv_t(id);
        if(id==T_OUTER_S||id==T_INNER_S){ if(lang==LANG_EN&&(!t||!t[0])) bad++; if(lang==LANG_JA&&t) bad++; }
        else if(!t||!t[0]) bad++; } }
    s_lang=LANG_JA; expect("prv_t: 全 id が有効",YN(!bad),"y"); }
  s_lang=LANG_EN; expect("English 外回り長",prv_t(T_OUTER_L),"Outer(CW)"); expect("English 内回り長",prv_t(T_INNER_L),"Inner(CCW)");
  expect("English 外回り短",prv_t(T_OUTER_S),"Outer"); expect("English 内回り短",prv_t(T_INNER_S),"Inner"); s_lang=LANG_JA;

  printf("--- v3.0 内回り/外回りの段階表示（Outer(CW) → Outer → 文字なし） ---\n");
  g_cw=7; g_real=1;   /* Gothic 14 の実寸（約 6〜7px/字）・Bitham 42 の数字（約 20px/字）に近づける */
  s_lang=LANG_EN; s_font_arrow=0;
  msg.n=0; adds(MESSAGE_KEY_UP_DEPS,"7"); adds(MESSAGE_KEY_DOWN_DEPS,"5"); addi(MESSAGE_KEY_UP_FLAGS,0); addi(MESSAGE_KEY_DOWN_FLAGS,0);
  addi(MESSAGE_KEY_STATUS,0); addi(MESSAGE_KEY_FETCHED_AGO_SEC,0); addi(MESSAGE_KEY_UP_MARK,3); addi(MESSAGE_KEY_DOWN_MARK,2); addi(MESSAGE_KEY_SHOW_AFTER_NEXT,1);
  prv_appmsg_received(&msg,NULL);
  if(!SMALL_SCREEN){
    expect("1 桁: Outer(CW)",T(s_arrow_sub_layer[0]),"Outer(CW)"); expect("1 桁: Inner(CCW)",T(s_arrow_sub_layer[1]),"Inner(CCW)");
    recv("17",0,"15",0,0,1);
    msg.n=0; addi(MESSAGE_KEY_UP_MARK,3); addi(MESSAGE_KEY_DOWN_MARK,2); prv_appmsg_received(&msg,NULL);
    /* v3.3: 文字は矢印の上の段に出すため、数字の桁数では短くならない（左セルの幅で判定） */
    expect("2 桁: Outer(CW)（v3.3 矢印の上）",T(s_arrow_sub_layer[0]),"Outer(CW)"); expect("2 桁: Inner(CCW)（v3.3 矢印の上）",T(s_arrow_sub_layer[1]),"Inner(CCW)");
  }
  g_real=0; g_cw=30; msg.n=0; addi(MESSAGE_KEY_UP_MARK,3); prv_appmsg_received(&msg,NULL);
  expect("極端に狭い: 文字なし（記号だけ）",T(s_arrow_sub_layer[0]),"<hidden>"); expect("記号は残る",T(s_arrow_layer[0]),"\xE2\x86\xBB");
  g_cw=14; g_real=0; s_lang=LANG_JA; msg.n=0; addi(MESSAGE_KEY_UP_MARK,0); addi(MESSAGE_KEY_DOWN_MARK,1); prv_appmsg_received(&msg,NULL);

  printf("--- v3.0 時計: 5 段階・範囲・順序・自動縮小・遅延読み込み ---\n");
  expect("既定の時計(保存なし): emery=0 / 小画面=1",YN((persist_clear(),prv_load_settings(),s_font_clk==(SMALL_SCREEN?1:0))),"y");
  for(int v=0;v<=4;v++){ persist_clear(); g_pe[PKEY_FONT_CLK]=1; g_pv[PKEY_FONT_CLK]=v; prv_load_settings(); char nm[40]; snprintf(nm,40,"保存値 %d は有効",v); expect(nm,YN(s_font_clk==v),"y"); }
  persist_clear(); g_pe[PKEY_FONT_CLK]=1; g_pv[PKEY_FONT_CLK]=5; prv_load_settings(); expect("保存値 5 は 0 へ",YN(s_font_clk==0),"y");
  persist_clear(); g_pe[PKEY_FONT_CLK]=1; g_pv[PKEY_FONT_CLK]=-1; prv_load_settings(); expect("保存値 -1 は 0 へ",YN(s_font_clk==0),"y");
  { int v=0, seq[6]; for(int i=0;i<6;i++){ seq[i]=v; v=prv_clk_next(v); }
    expect("SELECT の順 0→3→4→1→2→0",YN(seq[0]==0&&seq[1]==3&&seq[2]==4&&seq[3]==1&&seq[4]==2&&seq[5]==0),"y"); }
  persist_clear(); prv_load_settings(); s_lang=LANG_JA; recv("13,25",0,"2",1,0,1);
  msg.n=0; adds(MESSAGE_KEY_STATION_NAME,"新宿"); prv_appmsg_received(&msg,NULL);
  s_font_clk=4; prv_apply_footer_fonts(); prv_render_all(time(NULL));
  { int dy=(PBL_DISPLAY_WIDTH>=200)?168:108;
    expect("短い駅名: 時計は 34 のまま",YN(s_clk_eff==4),"y");
    expect("時計 34 のレイヤー幅 CLK_W+6",YN(s_clock_layer->l.f.size.w==CLK_W+6),"y");
    expect("時計 34 の右端は CLK_RIGHT",YN(s_clock_layer->l.f.origin.x+s_clock_layer->l.f.size.w==CLK_RIGHT),"y");
    expect("時計 34 の y/高さ",YN(s_clock_layer->l.f.origin.y==dy&&s_clock_layer->l.f.size.h==40),"y");
    expect("同梱フォント 34 を読み込み中(1 個)",YN(g_loaded[4]==1&&g_loaded[3]==0),"y");
    expect("時計のフォントは同梱 34",YN(s_clock_layer->font==(GFont)&g_cf[1]),"y");
    expect("更新時刻は時計の下に重ならない",YN(s_updated_layer->l.f.origin.y>=s_clock_layer->l.f.origin.y+36),"y"); }
  s_font_clk=3; prv_apply_footer_fonts(); expect("30 に切替: 34 は解放・30 を読み込み",YN(g_loaded[3]==1&&g_loaded[4]==0),"y");
  s_font_clk=0; prv_apply_footer_fonts(); expect("28 B に切替: 同梱フォントを解放",YN(g_loaded[3]==0&&g_loaded[4]==0),"y");
  expect("28 B のとき s_clk_eff=0",YN(s_clk_eff==0),"y");
  /* 自動縮小: 駅名が長いと 34 → 30 → 28 B（保存値は変えない） */
  { char big[96]="新宿"; int step=0; int shrank34=-1, shrank30=-1;
    for(int n=2;n<14;n++){ big[0]=0; for(int i=0;i<n;i++) strcat(big,"あ");
      msg.n=0; adds(MESSAGE_KEY_STATION_NAME,big); s_font_clk=4; prv_appmsg_received(&msg,NULL);
      if(s_clk_eff<4&&shrank34<0) shrank34=n; if(s_clk_eff==0&&shrank30<0) shrank30=n; (void)step; }
    expect("長い駅名で 34 が下がる",YN(shrank34>0),"y");
    expect("保存値は変わらない",YN(s_font_clk==4),"y");
    expect("さらに長いと 28 B まで",YN(shrank30<0||shrank30>=shrank34),"y");
    int cl=CLK_RIGHT-(s_clk_eff==4?70:s_clk_eff==3?61:50);
    expect("縮小後は駅名と 4px 以上あく(または最小)",YN(cl>=STN_X+s_stn_w+4||s_clk_eff==0),"y"); }
  msg.n=0; adds(MESSAGE_KEY_STATION_NAME,"新宿"); prv_appmsg_received(&msg,NULL);
  s_font_clk=0;

  printf("--- v3.0 矢印フォントの遅延読み込み（使う段だけ） ---\n");
  for(int i=0;i<3;i++) s_marker_used[i]=false; prv_marker_release_unused();   /* 状態を空にする */
  s_font_arrow=0; recv("13,25",0,"2",1,0,1);
  expect("矢印 28 のみ読み込み中",YN(g_loaded[0]==1&&g_loaded[1]==0&&g_loaded[2]==0),"y");
  s_font_arrow=2; prv_render_all(time(NULL));
  expect("矢印 44 を指定: 読み込み中の段 = 使った段（使わない段は解放）",YN(g_loaded[0]==s_marker_used[0]&&g_loaded[1]==s_marker_used[1]&&g_loaded[2]==s_marker_used[2]),"y");
  s_font_arrow=0; prv_render_all(time(NULL)); expect("28 に戻すと 28 だけ",YN(g_loaded[0]==1&&g_loaded[1]==0&&g_loaded[2]==0),"y");

  printf("--- v3.0 駅名の収まり（English の長い駅名） ---\n");
  s_lang=LANG_EN; g_cw=7;
  msg.n=0; adds(MESSAGE_KEY_STATION_NAME,"Yoyogi-Uehara\nTokyo Metro Chiyoda Line"); prv_appmsg_received(&msg,NULL);
  expect("駅名は表示幅に収まる",YN(s_stn_w<=STATION_W),"y");
  { const char*t=s_line_layer->text; int L=(int)strlen(t); expect("長い路線名は末尾「…」",YN(L>=3&&!strcmp(t+L-3,"\xE2\x80\xA6")),"y"); }
  msg.n=0; adds(MESSAGE_KEY_STATION_NAME,"Shinjuku"); prv_appmsg_received(&msg,NULL);
  expect("短い駅名はそのまま",T(s_station_layer),"Shinjuku");
  { char big[80]=""; for(int i=0;i<30;i++) strcat(big,"W"); msg.n=0; adds(MESSAGE_KEY_STATION_NAME,big); prv_appmsg_received(&msg,NULL);
    int L=(int)strlen(s_station_layer->text); expect("極端に長い駅名は末尾「…」",YN(L>=3&&!strcmp(s_station_layer->text+L-3,"\xE2\x80\xA6")),"y");
    expect("省略後も表示幅に収まる",YN(s_stn_w<=STATION_W),"y"); }
  g_cw=14; s_lang=LANG_JA;

  printf("--- v3.0 フォント設定画面（英語・時計の行・小画面の行数） ---\n");
  g_win.root.f=GRect(0,0,PBL_DISPLAY_WIDTH,PBL_DISPLAY_HEIGHT);
  s_lang=LANG_EN; prv_cfg_window_load(&g_win);
  expect("English 題名",s_cfg_title_layer->text,"Font settings");
  s_cfg_cursor=0; s_cfg_top=0; prv_cfg_refresh(); expect("English 行 0",s_cfg_row_layers[0]->text,"Heading: Gothic 14");
  s_cfg_cursor=7; s_font_clk=0; prv_cfg_refresh(); expect("English 行 7",s_cfg_row_layers[7]->text,"Clock: Gothic 28 B");
  s_font_clk=3; prv_cfg_refresh(); expect("時計 30 の表示",s_cfg_row_layers[7]->text,"Clock: Narrow 30 B");
  s_font_clk=4; prv_cfg_refresh(); expect("時計 34 の表示",s_cfg_row_layers[7]->text,"Clock: Narrow 34 B");
  s_cfg_cursor=7; s_font_clk=0; prv_cfg_select(NULL,NULL); expect("SELECT: 28B→30",YN(s_font_clk==3),"y");
  prv_cfg_select(NULL,NULL); expect("SELECT: 30→34",YN(s_font_clk==4),"y");
  prv_cfg_select(NULL,NULL); expect("SELECT: 34→24B",YN(s_font_clk==1),"y");
  prv_cfg_select(NULL,NULL); expect("SELECT: 24B→18B",YN(s_font_clk==2),"y");
  prv_cfg_select(NULL,NULL); expect("SELECT: 18B→28B",YN(s_font_clk==0),"y");
  s_cfg_cursor=0; s_cfg_top=0; prv_cfg_refresh();
  msg.n=0; addi(MESSAGE_KEY_LANG,0); prv_appmsg_received(&msg,NULL);
  expect("画面を開いたまま言語が変わると日本語になる",s_cfg_title_layer->text,"フォント設定"); expect("行 0 も日本語",s_cfg_row_layers[0]->text,"見出し: Gothic 14");
  { int vis=0; s_cfg_top=0; s_cfg_cursor=0; prv_cfg_refresh(); for(int i=0;i<FONT_ITEMS;i++) if(!text_layer_get_layer(s_cfg_row_layers[i])->hidden) vis++;
    expect("同時に見える行数 = CFG_VISIBLE",YN(vis==CFG_VISIBLE),"y");
    int last=0; for(int i=0;i<FONT_ITEMS;i++) if(!text_layer_get_layer(s_cfg_row_layers[i])->hidden){ int b=s_cfg_row_layers[i]->l.f.origin.y+s_cfg_row_layers[i]->l.f.size.h; if(b>last) last=b; }
    expect("行は案内文の上に収まる",YN(last<=s_cfg_hint_layer->l.f.origin.y),"y"); }
  prv_cfg_window_unload(&g_win); expect("unload 後はポインタを残さない",YN(s_cfg_title_layer==NULL),"y");
  msg.n=0; addi(MESSAGE_KEY_LANG,1); prv_appmsg_received(&msg,NULL); expect("画面が閉じていても LANG を安全に受信",YN(s_lang==LANG_EN),"y");
  s_lang=LANG_JA; s_font_clk=0;


  printf("--- v3.3 方面名（矢印の上・長い→短い→なし・「分」は右下・小画面は見出し「次」を消す） ---\n");
  {
    s_lang=LANG_JA; s_font_arrow=0; s_font_lnum=0; s_font_unit=0; s_font_head=0; g_cw=7; g_real=1;
    #define DN(u,d) do{ msg.n=0; adds(MESSAGE_KEY_UP_DIR_NAME,u); adds(MESSAGE_KEY_DOWN_DIR_NAME,d); addi(MESSAGE_KEY_UP_MARK,0); addi(MESSAGE_KEY_DOWN_MARK,1); prv_appmsg_received(&msg,NULL); }while(0)
    recv("7",0,"12",0,0,1);
    DN("新宿方面\n新宿","高尾方面\n高尾");
    expect("受信: 長い表記",s_dn[0][0],"新宿方面"); expect("受信: 短い表記",s_dn[0][1],"新宿");
    expect("上段: 長い表記を出す",T(s_arrow_sub_layer[0]),"新宿方面"); expect("下段: 長い表記を出す",T(s_arrow_sub_layer[1]),"高尾方面");
    for(int d=0;d<2;d++){ char nm[64];
      snprintf(nm,64,"段%d: 方面名は矢印より上",d); expect(nm,YN(s_arrow_sub_layer[d]->l.f.origin.y+s_arrow_sub_layer[d]->l.f.size.h<=s_arrow_layer[d]->l.f.origin.y+12),"y");
      snprintf(nm,64,"段%d: 右端は区切り線の手前",d); expect(nm,YN(s_arrow_sub_layer[d]->l.f.origin.x+s_arrow_sub_layer[d]->l.f.size.w<=DIVIDER_X+2),"y");
      snprintf(nm,64,"段%d: 「分」は数字の右下（下端が数字の下端より上）",d);
      expect(nm,YN(s_l_unit_layer[d]->l.f.origin.y>s_l_num_layer[d]->l.f.origin.y && s_l_unit_layer[d]->l.f.origin.y+s_l_unit_layer[d]->l.f.size.h<=s_l_num_layer[d]->l.f.origin.y+s_l_num_layer[d]->l.f.size.h),"y");
      snprintf(nm,64,"段%d: 方面名と「分」が重ならない",d);
      expect(nm,YN(s_arrow_sub_layer[d]->l.f.origin.y+s_arrow_sub_layer[d]->l.f.size.h<=s_l_unit_layer[d]->l.f.origin.y),"y"); }
    expect("下段の方面名は上段の数字より下",YN(s_arrow_sub_layer[1]->l.f.origin.y>=s_l_num_layer[0]->l.f.origin.y+s_l_num_layer[0]->l.f.size.h-12),"y");
    if(SMALL_SCREEN){ expect("小画面: 方面名を出すと見出し「次」は消える",T(s_head_next_layer),"<hidden>"); expect("小画面: 「その次」は残る",YN(!s_head_after_layer->l.hidden),"y"); }
    else { expect("emery: 見出し「次」は残る",YN(!s_head_next_layer->l.hidden),"y");
           expect("emery: 方面名は見出しの下",YN(s_arrow_sub_layer[0]->l.f.origin.y>=s_head_next_layer->l.f.origin.y+s_head_next_layer->l.f.size.h-2),"y"); }
    /* 長い → 短い → なし */
    DN("元町・中華街方面\n元町・中華街","和光市方面\n和光市");
    g_real=0; g_cw=12; prv_render_all(time(NULL));
    { int w=prv_text_w("元町・中華街方面",fonts_get_system_font(FONT_KEY_GOTHIC_14)), ws=prv_text_w("元町・中華街",fonts_get_system_font(FONT_KEY_GOTHIC_14));
      int lim=DIVIDER_X-3;
      const char*want=(ARROW_X+w+ARROW_GAP<=lim)?"元町・中華街方面":(ARROW_X+ws+ARROW_GAP<=lim)?"元町・中華街":"<hidden>";
      expect("入る最初の表記（長い→短い→なし）",T(s_arrow_sub_layer[0]),want); }
    g_cw=40; prv_render_all(time(NULL));
    expect("極端に狭い: 方面名なし（矢印は残る）",T(s_arrow_sub_layer[1]),"<hidden>"); expect("矢印は残る",YN(!s_arrow_layer[1]->l.hidden),"y");
    g_real=1; g_cw=7;
    /* 空文字 = 出さない（オフ・名前なし）。小画面でも見出し「次」が戻る */
    DN("","");
    expect("空文字: 方面名なし",T(s_arrow_sub_layer[0]),"<hidden>");
    expect("空文字: 見出し「次」を出す",YN(!s_head_next_layer->l.hidden),"y");
    /* 環状線: 名前がなければ従来の 内回り/外回り（矢印の上） */
    msg.n=0; adds(MESSAGE_KEY_UP_DIR_NAME,""); adds(MESSAGE_KEY_DOWN_DIR_NAME,""); addi(MESSAGE_KEY_UP_MARK,2); addi(MESSAGE_KEY_DOWN_MARK,3); prv_appmsg_received(&msg,NULL);
    expect("環状線・名前なし: 内回り",T(s_arrow_sub_layer[0]),"内回り");
    msg.n=0; adds(MESSAGE_KEY_UP_DIR_NAME,"新宿・池袋方面\n新宿・池袋"); prv_appmsg_received(&msg,NULL);
    expect("環状線・書き換えた名前を優先",T(s_arrow_sub_layer[0]),"新宿・池袋方面");
    /* 欠落時は前の値を保つ（STATUS だけの通知で消えない） */
    msg.n=0; addi(MESSAGE_KEY_STATUS,0); prv_appmsg_received(&msg,NULL);
    expect("欠落: 前の値を保つ",s_dn[0][0],"新宿・池袋方面");
    /* UTF-8 の途中で切らない（39 バイトに収める） */
    msg.n=0; adds(MESSAGE_KEY_UP_DIR_NAME,"あいうえおかきくけこさしすせそ\nあ"); prv_appmsg_received(&msg,NULL);
    expect("長すぎる名前は文字の境目で切る（13 文字 = 39 バイト）",s_dn[0][0],"あいうえおかきくけこさしす");
    /* 「その次」オフ: 画面の右端まで使える */
    DN("新宿方面\n新宿","高尾方面\n高尾"); recv("7",0,"12",0,0,0);
    expect("「その次」オフでも方面名を出す",T(s_arrow_sub_layer[0]),"新宿方面");
    expect("「その次」オフ: 右端は画面内",YN(s_arrow_sub_layer[0]->l.f.origin.x+s_arrow_sub_layer[0]->l.f.size.w<=SCREEN_W),"y");
    recv("7",0,"12",0,0,1); DN("",""); g_real=0; g_cw=14;
  }
  printf("--- v3.0 小画面用の座標がハードコードされていない（定数だけ参照） ---\n");
  expect("矢印の左端は ARROW_X",YN(s_arrow_layer[0]->l.f.origin.x==ARROW_X||s_arrow_layer[0]->l.f.origin.x==0),"y");
  expect("区切り線の x は DIVIDER_X",YN(s_divider_layer->f.origin.x==DIVIDER_X),"y");
  expect("駅名は STN_X",YN(s_station_layer->l.f.origin.x==STN_X),"y");
  printf("\n=== %d checks, %d failed ===\n",total,fails);
  return fails?1:0;
}
