CREATE TABLE "traffic_facets" (
	"day" date NOT NULL,
	"facet" text NOT NULL,
	"value" text NOT NULL,
	"visits" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "traffic_facets_day_facet_value_pk" PRIMARY KEY("day","facet","value")
);
--> statement-breakpoint
CREATE TABLE "traffic_hours" (
	"day" date NOT NULL,
	"hour" smallint NOT NULL,
	"page_views" integer DEFAULT 0 NOT NULL,
	"visits" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "traffic_hours_day_hour_pk" PRIMARY KEY("day","hour")
);
