package main

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"gorm.io/driver/mysql"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"gorm.io/gorm/logger"
	"gorm.io/gorm/schema"
)

type User struct {
	ID       uint64 `json:"-"`
	OpenID   string `gorm:"size:64;uniqueIndex" json:"-"`
	Birthday string `gorm:"size:10" json:"birthday"`
	Years    int    `json:"years"`
}
type Session struct {
	Hash    string `gorm:"primaryKey;size:64"`
	UserID  uint64
	Expires int64 `gorm:"index"`
}
type Wish struct {
	ID           uint64 `json:"id"`
	UserID       uint64 `gorm:"index" json:"-"`
	Title        string `gorm:"size:50" json:"title"`
	Description  string `gorm:"size:500" json:"description"`
	Priority     int    `json:"priority"`
	Status       int    `json:"status"`
	Public       bool   `gorm:"index" json:"-"`
	CreateTime   int64  `json:"createTime"`
	CompleteTime int64  `json:"completeTime"`
}
type Import struct {
	UserID uint64 `gorm:"primaryKey;autoIncrement:false"`
	Source string `gorm:"primaryKey;size:64"`
}
type API struct {
	db     *gorm.DB
	secret string
}

func main() {
	dsn := os.Getenv("MYSQL_DSN")
	if dsn == "" {
		log.Fatal("missing MYSQL_DSN")
	}
	db, err := gorm.Open(mysql.Open(dsn), &gorm.Config{NamingStrategy: schema.NamingStrategy{TablePrefix: "lc_"}, Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		log.Fatal("database unavailable")
	}
	pool, err := db.DB()
	if err != nil {
		log.Fatal(err)
	}
	pool.SetMaxOpenConns(10)
	pool.SetConnMaxLifetime(5 * time.Minute)
	if err = db.AutoMigrate(&User{}, &Wish{}, &Session{}, &Import{}); err != nil {
		log.Fatal(err)
	}
	// Retire historical visibility flags without deleting any wishes.
	if err = db.Model(&Wish{}).Where("public = ?", true).Update("public", false).Error; err != nil {
		log.Fatal(err)
	}
	a := API{db, strings.TrimSpace(os.Getenv("WX_SECRET"))}
	if dir := os.Getenv("CREDENTIALS_DIRECTORY"); dir != "" {
		b, err := os.ReadFile(dir + "/secret")
		if err != nil {
			log.Fatal(err)
		}
		a.secret = strings.TrimSpace(string(b))
	}
	gin.SetMode(gin.ReleaseMode)
	r := gin.New()
	r.Use(gin.Recovery(), func(c *gin.Context) {
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 2<<20)
		c.Header("Cache-Control", "no-store")
	})
	r.GET("/health", func(c *gin.Context) {
		if good(c, pool.PingContext(c)) {
			c.JSON(200, gin.H{"ok": true, "wechatConfigured": a.secret != ""})
		}
	})
	r.POST("/login", a.login)
	g := r.Group("/", a.auth)
	g.GET("/me", func(c *gin.Context) { c.JSON(200, user(c)) })
	g.PUT("/me", a.profile)
	g.DELETE("/session", func(c *gin.Context) {
		if good(c, a.db.Where("hash = ?", digest(token(c))).Delete(&Session{}).Error) {
			c.Status(204)
		}
	})
	g.GET("/wishes", a.list)
	g.POST("/wishes", a.add)
	g.POST("/import", a.migrate)
	g.PUT("/wishes/:id", a.change)
	g.GET("/wishes/:id", a.detail)
	g.DELETE("/wishes/:id", a.change)
	srv := http.Server{Addr: "127.0.0.1:18276", Handler: r, ReadTimeout: 10 * time.Second, WriteTimeout: 15 * time.Second, IdleTimeout: 60 * time.Second}
	log.Fatal(srv.ListenAndServe())
}
func fail(c *gin.Context, status int, msg string) { c.AbortWithStatusJSON(status, gin.H{"error": msg}) }
func good(c *gin.Context, err error) bool {
	if err != nil {
		fail(c, 500, "数据操作失败")
		return false
	}
	return true
}
func invalid(c *gin.Context) { fail(c, 400, "请检查输入内容") }
func digest(t string) string { return fmt.Sprintf("%x", sha256.Sum256([]byte(t))) }
func token(c *gin.Context) string {
	v, ok := strings.CutPrefix(c.GetHeader("Authorization"), "Bearer ")
	if !ok || len(v) != 64 {
		return ""
	}
	return v
}
func user(c *gin.Context) User { return c.MustGet("user").(User) }
func (a API) auth(c *gin.Context) {
	if token(c) == "" {
		fail(c, 401, "请先登录")
		return
	}
	var u User
	err := a.db.Table("lc_users u").Select("u.*").Joins("JOIN lc_sessions s ON s.user_id=u.id").Where("s.hash=? AND s.expires>?", digest(token(c)), time.Now().Unix()).Take(&u).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		fail(c, 401, "请重新登录")
		return
	}
	if good(c, err) {
		c.Set("user", u)
	}
}
func (a API) login(c *gin.Context) {
	var b struct{ Code string }
	if c.ShouldBindJSON(&b) != nil || b.Code == "" || len(b.Code) > 256 {
		invalid(c)
		return
	}
	if a.secret == "" {
		fail(c, 503, "服务端尚未配置微信密钥")
		return
	}
	q := url.Values{"appid": {"wx189e189ac1785738"}, "secret": {a.secret}, "js_code": {b.Code}, "grant_type": {"authorization_code"}}
	resp, err := (&http.Client{Timeout: 6 * time.Second}).Get("https://api.weixin.qq.com/sns/jscode2session?" + q.Encode())
	if err != nil {
		fail(c, 502, "微信服务暂不可用")
		return
	}
	defer resp.Body.Close()
	var wx struct {
		OpenID  string
		ErrCode int
	}
	if json.NewDecoder(resp.Body).Decode(&wx) != nil || wx.OpenID == "" || wx.ErrCode != 0 {
		fail(c, 502, "微信登录失败，请重试")
		return
	}
	u := User{OpenID: wx.OpenID, Years: 80}
	if !good(c, a.db.Clauses(clause.OnConflict{DoNothing: true}).Create(&u).Error) {
		return
	}
	var current User
	if !good(c, a.db.Where("open_id=?", wx.OpenID).First(&current).Error) {
		return
	}
	key := make([]byte, 32)
	if _, err = rand.Read(key); !good(c, err) {
		return
	}
	t := hex.EncodeToString(key)
	a.db.Where("expires<=?", time.Now().Unix()).Delete(&Session{})
	if good(c, a.db.Create(&Session{digest(t), current.ID, time.Now().Add(30 * 24 * time.Hour).Unix()}).Error) {
		c.JSON(200, gin.H{"token": t, "profile": current})
	}
}
func (a API) profile(c *gin.Context) {
	var p User
	if c.ShouldBindJSON(&p) != nil || p.Years < 1 || p.Years > 150 {
		invalid(c)
		return
	}
	if p.Birthday != "" {
		_, err := time.Parse(time.DateOnly, p.Birthday)
		if err != nil || p.Birthday < "1900-01-01" || p.Birthday > time.Now().In(time.FixedZone("CST", 28800)).Format(time.DateOnly) {
			invalid(c)
			return
		}
	}
	u := user(c)
	u.Birthday = p.Birthday
	u.Years = p.Years
	if good(c, a.db.Model(&u).Select("Birthday", "Years").Updates(&u).Error) {
		c.JSON(200, u)
	}
}
func (a API) list(c *gin.Context) {
	rows := []Wish{}
	if good(c, a.db.Where("user_id=?", user(c).ID).Order("id desc").Find(&rows).Error) {
		c.JSON(200, rows)
	}
}
func (w *Wish) prepare(uid uint64) bool {
	w.ID = 0
	w.UserID = uid
	w.Public = false
	w.Title = strings.TrimSpace(w.Title)
	w.Description = strings.TrimSpace(w.Description)
	now := time.Now().UnixMilli()
	if w.CreateTime <= 0 || w.CreateTime > now {
		w.CreateTime = now
	}
	if w.Status == 0 {
		w.CompleteTime = 0
	} else if w.CompleteTime < w.CreateTime || w.CompleteTime > now {
		w.CompleteTime = now
	}
	return w.Title != "" && w.Description != "" && utf8.RuneCountInString(w.Title) <= 50 && utf8.RuneCountInString(w.Description) <= 500 && w.Priority >= 0 && w.Priority <= 2 && w.Status >= 0 && w.Status <= 1
}
func (a API) add(c *gin.Context) {
	var w Wish
	if c.ShouldBindJSON(&w) != nil {
		invalid(c)
		return
	}
	if !w.prepare(user(c).ID) {
		invalid(c)
		return
	}
	if good(c, a.db.Create(&w).Error) {
		c.JSON(201, w)
	}
}

// Preserve the original JSON field order for retry keys, including the retired visibility flag.
type legacyWish struct {
	ID           uint64 `json:"id"`
	UserID       uint64 `json:"-"`
	Title        string `json:"title"`
	Description  string `json:"description"`
	Priority     int    `json:"priority"`
	Status       int    `json:"status"`
	Public       bool   `json:"public"`
	CreateTime   int64  `json:"createTime"`
	CompleteTime int64  `json:"completeTime"`
}

func (a API) migrate(c *gin.Context) {
	var b struct {
		Source string
		Items  []legacyWish
	}
	if c.ShouldBindJSON(&b) != nil || len(b.Source) < 8 || len(b.Source) > 64 || len(b.Items) == 0 || len(b.Items) > 1000 {
		invalid(c)
		return
	}
	uid := user(c).ID
	// Include the snapshot so a changed batch cannot be mistaken for a retry.
	raw, err := json.Marshal(b.Items)
	if !good(c, err) {
		return
	}
	key := digest(b.Source + ":" + string(raw))
	items := make([]Wish, len(b.Items))
	for i, w := range b.Items {
		items[i] = Wish(w)
		if !items[i].prepare(uid) {
			invalid(c)
			return
		}
	}
	err = a.db.Transaction(func(tx *gorm.DB) error {
		result := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&Import{uid, key})
		if result.Error != nil || result.RowsAffected == 0 {
			return result.Error
		}
		return tx.CreateInBatches(&items, 100).Error
	})
	if good(c, err) {
		c.Status(204)
	}
}
func (a API) detail(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil || id == 0 {
		invalid(c)
		return
	}
	var w Wish
	err = a.db.Where("id=? AND user_id=?", id, user(c).ID).Take(&w).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		fail(c, 404, "愿望不存在")
		return
	}
	if good(c, err) {
		c.JSON(200, w)
	}
}

func (a API) change(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil || id == 0 {
		invalid(c)
		return
	}
	q := a.db.Model(&Wish{}).Where("id=? AND user_id=?", id, user(c).ID)
	var res *gorm.DB
	if c.Request.Method == "DELETE" {
		res = q.Delete(&Wish{})
	} else {
		var p struct {
			Status      *int
			Title       *string
			Description *string
			Priority    *int
		}
		if c.ShouldBindJSON(&p) != nil {
			invalid(c)
			return
		}
		fields := map[string]any{}
		if p.Title != nil {
			title := strings.TrimSpace(*p.Title)
			if title == "" || utf8.RuneCountInString(title) > 50 {
				invalid(c)
				return
			}
			fields["title"] = title
		}
		if p.Description != nil {
			description := strings.TrimSpace(*p.Description)
			if description == "" || utf8.RuneCountInString(description) > 500 {
				invalid(c)
				return
			}
			fields["description"] = description
		}
		if p.Priority != nil {
			if *p.Priority < 0 || *p.Priority > 2 {
				invalid(c)
				return
			}
			fields["priority"] = *p.Priority
		}
		if p.Status != nil {
			if *p.Status != 0 && *p.Status != 1 {
				invalid(c)
				return
			}
			fields["status"] = *p.Status
			fields["complete_time"] = 0
			if *p.Status == 1 {
				fields["complete_time"] = time.Now().UnixMilli()
			}
		}
		if len(fields) == 0 {
			invalid(c)
			return
		}
		res = q.Updates(fields)
	}
	if !good(c, res.Error) {
		return
	}
	if res.RowsAffected == 0 {
		var count int64
		if c.Request.Method != "DELETE" {
			if !good(c, a.db.Model(&Wish{}).Where("id=? AND user_id=?", id, user(c).ID).Count(&count).Error) {
				return
			}
		}
		if count == 0 {
			fail(c, 404, "愿望不存在")
			return
		}
	}
	c.Status(204)
}
