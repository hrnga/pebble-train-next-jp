/* Minimal stub of the Pebble SDK API surface used by the app — syntax/type check ONLY */
#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>
#include <time.h>
#include <stdio.h>
#include <string.h>
typedef struct { int16_t x, y; } GPoint;
typedef struct { int16_t w, h; } GSize;
typedef struct { GPoint origin; GSize size; } GRect;
#define GRect(x,y,w,h) ((GRect){{(x),(y)},{(w),(h)}})
typedef struct { uint8_t argb; } GColor;
#define GColorBlack ((GColor){0xC0})
#define GColorWhite ((GColor){0xFF})
#define GColorClear ((GColor){0x00})
#define GColorRed ((GColor){0xF0})
#define GColorOrange ((GColor){0xF4})
#define GColorDarkGray ((GColor){0xD5})
#define GColorLightGray ((GColor){0xEA})
#define PBL_IF_COLOR_ELSE(c,bw) (c)
typedef void* GFont; typedef struct Window Window; typedef struct Layer Layer; typedef struct TextLayer TextLayer;
typedef struct GContext GContext; typedef int GTextAlignment; typedef int GTextOverflowMode; typedef int GCornerMask;
enum { GTextAlignmentLeft, GTextAlignmentCenter, GTextAlignmentRight };
enum { GTextOverflowModeWordWrap, GTextOverflowModeTrailingEllipsis, GTextOverflowModeFill };
enum { GCornerNone };
#define FONT_KEY_GOTHIC_14 "a"
#define FONT_KEY_GOTHIC_14_BOLD "h"
#define FONT_KEY_GOTHIC_18_BOLD "b"
#define FONT_KEY_GOTHIC_24_BOLD "c"
#define FONT_KEY_GOTHIC_28_BOLD "d"
#define FONT_KEY_BITHAM_42_BOLD "e"
GFont fonts_get_system_font(const char*);
TextLayer *text_layer_create(GRect); void text_layer_destroy(TextLayer*);
Layer *text_layer_get_layer(TextLayer*);
void text_layer_set_text(TextLayer*, const char*); void text_layer_set_font(TextLayer*, GFont);
void text_layer_set_text_color(TextLayer*, GColor); void text_layer_set_background_color(TextLayer*, GColor);
void text_layer_set_text_alignment(TextLayer*, GTextAlignment); void text_layer_set_overflow_mode(TextLayer*, GTextOverflowMode);
Layer *layer_create(GRect); void layer_destroy(Layer*); void layer_add_child(Layer*, Layer*);
void layer_set_hidden(Layer*, bool); bool layer_get_hidden(const Layer*); void layer_set_frame(Layer*, GRect); GRect layer_get_bounds(const Layer*);
void layer_set_update_proc(Layer*, void (*)(Layer*, GContext*));
void graphics_context_set_fill_color(GContext*, GColor); void graphics_fill_rect(GContext*, GRect, uint16_t, GCornerMask);
GSize graphics_text_layout_get_content_size(const char*, GFont, GRect, GTextOverflowMode, GTextAlignment);
typedef struct { void (*load)(Window*); void (*unload)(Window*); } WindowHandlers;
Window *window_create(void); void window_destroy(Window*); Layer *window_get_root_layer(Window*);
void window_set_window_handlers(Window*, WindowHandlers); void window_stack_push(Window*, bool);
void window_set_background_color(Window*, GColor);
typedef enum { SECOND_UNIT = 1 } TimeUnits;
void tick_timer_service_subscribe(TimeUnits, void (*)(struct tm*, TimeUnits)); void tick_timer_service_unsubscribe(void);
bool persist_exists(uint32_t); int32_t persist_read_int(uint32_t); int persist_write_int(uint32_t, int32_t);
typedef int AppMessageResult; enum { APP_MSG_OK = 0 };
typedef struct { uint32_t key; uint8_t type; uint16_t length; union { uint8_t uint8; int8_t int8; int32_t int32; char cstring[1]; } value[1]; } Tuple;
typedef struct DictionaryIterator DictionaryIterator;
Tuple *dict_find(const DictionaryIterator*, uint32_t); int dict_write_uint8(DictionaryIterator*, uint32_t, uint8_t);
void app_message_register_inbox_received(void (*)(DictionaryIterator*, void*));
void app_message_register_inbox_dropped(void (*)(AppMessageResult, void*));
void app_message_register_outbox_failed(void (*)(DictionaryIterator*, AppMessageResult, void*));
AppMessageResult app_message_open(uint32_t, uint32_t); uint32_t app_message_inbox_size_maximum(void);
AppMessageResult app_message_outbox_begin(DictionaryIterator**); AppMessageResult app_message_outbox_send(void);
enum { MESSAGE_KEY_UP_DEPS, MESSAGE_KEY_DOWN_DEPS, MESSAGE_KEY_STATUS, MESSAGE_KEY_FETCHED_AGO_SEC,
  MESSAGE_KEY_STATION_NAME, MESSAGE_KEY_UP_FLAGS, MESSAGE_KEY_DOWN_FLAGS, MESSAGE_KEY_SHOW_AFTER_NEXT, MESSAGE_KEY_REQ_REFRESH, MESSAGE_KEY_UP_MARK, MESSAGE_KEY_DOWN_MARK,
  MESSAGE_KEY_REFRESH_MIN, MESSAGE_KEY_ALERT_MIN, MESSAGE_KEY_LANG, MESSAGE_KEY_UP_DIR_NAME, MESSAGE_KEY_DOWN_DIR_NAME };
#define APP_LOG_LEVEL_INFO 1
#define APP_LOG_LEVEL_WARNING 2
#define APP_LOG(l, ...) ((void)(l))
void app_event_loop(void);

typedef void* ClickRecognizerRef; typedef void (*ClickHandler)(ClickRecognizerRef, void*); typedef void (*ClickConfigProvider)(void*);
typedef enum { BUTTON_ID_BACK, BUTTON_ID_UP, BUTTON_ID_SELECT, BUTTON_ID_DOWN } ButtonId;
#define FONT_KEY_GOTHIC_18 "f"
#define FONT_KEY_GOTHIC_24 "g"
#define RESOURCE_ID_MARKER_28 28
#define RESOURCE_ID_MARKER_36 36
#define RESOURCE_ID_MARKER_44 44
typedef uint32_t ResHandle;
ResHandle resource_get_handle(uint32_t id); GFont fonts_load_custom_font(ResHandle h); void fonts_unload_custom_font(GFont f);
void window_single_click_subscribe(ButtonId, ClickHandler); void window_long_click_subscribe(ButtonId, uint16_t, ClickHandler, ClickHandler);
void window_set_click_config_provider(Window*, ClickConfigProvider); void window_stack_pop(bool);

#ifndef PBL_DISPLAY_WIDTH
#define PBL_DISPLAY_WIDTH 200   /* emery。小画面は -DPBL_DISPLAY_WIDTH=144 */
#endif
#define PBL_DISPLAY_HEIGHT (PBL_DISPLAY_WIDTH >= 200 ? 228 : 168)
#define RESOURCE_ID_CLK_30 30
#define RESOURCE_ID_CLK_34 34
const char *i18n_get_system_locale(void); uint32_t heap_bytes_free(void);
